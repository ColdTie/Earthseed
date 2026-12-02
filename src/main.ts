import RAPIER from '@dimforge/rapier3d-compat';
import { VILLAGE } from './data/arenas/village';
import { TUNING } from './data/tuning';
import { RUNE_REGISTRY } from './data/runes';
import { GameSession } from './game/session';
import { Hud } from './ui/hud';
import { SigilStore, type KeyValueStore } from './ui/sigilStore';
import { GlowLayer } from './render/glow';
import { Highlighter } from './render/highlight';
import { Ghost } from './render/ghost';
import { projectCandidates } from './render/picker';
import { pickAt } from './ui/picking';
import './ui/styles.css';
import { buildTerrain } from './world/layout';
import { createPhysics } from './physics/world';
import { createRenderer } from './render/renderer';
import { buildScene } from './render/scene';
import { syncWorn } from './engine';
import { Animator } from './render/animator';
import { Effects } from './render/effects';
import { WardShells } from './render/wardShells';
import { CameraRig } from './render/camera';
import { syncProps } from './render/sync';

declare global {
  interface Window {
    __magic?: {
      ready: boolean;
      settle(steps?: number): void;
      rotate(dir: 1 | -1, instant?: boolean): void;
      zoom(factor: number): void;
      render(): void;
      session: GameSession;
      screenOf(id: string): { x: number; y: number } | null;
      place(id: string, x: number, y: number): void;
      drawCalls(): number;
      frameTime(frames?: number): number;
    };
  }
}

async function start(): Promise<void> {
  const container = document.getElementById('stage');
  if (!container) return;
  await RAPIER.init();

  const session = new GameSession();
  const terrain = buildTerrain(VILLAGE);
  const physics = createPhysics(RAPIER, VILLAGE, terrain);
  const view = buildScene(VILLAGE, terrain, session.state);
  const glow = new GlowLayer(view.mages);
  const renderer = createRenderer(container);
  const rig = new CameraRig(view.bounds);

  const aspect = () => container.clientWidth / Math.max(1, container.clientHeight);
  const render = () => {
    rig.update(0, aspect());
    renderer.render(view.scene, rig.camera);
  };

  window.addEventListener('resize', () => renderer.setSize(container.clientWidth, container.clientHeight));
  let storage: KeyValueStore | null = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  const hud = new Hud(session, RUNE_REGISTRY, new SigilStore(storage), { rotate: (d) => rig.rotate(d) });
  document.body.append(hud.root);
  hud.setNames(new Map(VILLAGE.props.map((p) => [p.id, p.name])));
  const highlighter = new Highlighter(view);
  const ghost = new Ghost(VILLAGE, terrain, view);
  view.scene.add(ghost.group);
  const animator = new Animator(VILLAGE, terrain, view, physics);
  const effects = new Effects(VILLAGE, terrain, view);
  view.scene.add(effects.group);
  const wards = new WardShells(view);

  const candidatesOnScreen = () => {
    const t = hud.targetingView;
    return t.active ? projectCandidates(view, rig.camera, renderer.domElement, t.targets, t.aims) : [];
  };
  renderer.domElement.addEventListener('click', (e) => {
    if (hud.scryPanel.open) {
      const foes = session.state.casters.filter((c) => c.side !== session.player.side && !c.knockedOut).map((c) => c.id);
      const hit = pickAt(projectCandidates(view, rig.camera, renderer.domElement, [], foes), { x: e.clientX, y: e.clientY }, TUNING.ui.pickRadiusPx)[0];
      if (hit) {
        hud.scryPanel.pick(hit.id);
        return;
      }
    }
    const hits = pickAt(candidatesOnScreen(), { x: e.clientX, y: e.clientY }, TUNING.ui.pickRadiusPx);
    if (hits.length === 1) hud.pick(hits[0]!.id, e.shiftKey);
    else if (hits.length > 1) hud.showOverlap(hits.map((h) => h.id), e.clientX, e.clientY, e.shiftKey);
    else hud.overlap.hide();
  });
  container.addEventListener('wheel', (e) => {
    e.preventDefault();
    rig.zoomBy(e.deltaY < 0 ? TUNING.scene.zoomStep : 1 / TUNING.scene.zoomStep);
  }, { passive: false });

  // Enemy turns play out one at a time, each after the last has finished animating.
  let enemyWait = 0;
  const driveEnemies = (dt: number) => {
    if (!session.enemyToAct) {
      enemyWait = 0;
      return;
    }
    if (animator.busy) return;
    enemyWait += dt * 1000;
    if (enemyWait >= TUNING.ai.stepPauseMs) {
      enemyWait = 0;
      session.stepEnemy();
    }
  };

  const step = TUNING.physics3d.fixedStep;
  let last = performance.now();
  let acc = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= step) {
      physics.step();
      acc -= step;
    }
    driveEnemies(dt);
    animator.update(session.state, dt);
    if (animator.pending.length > 0) {
      const changes = animator.pending.splice(0);
      effects.trigger(changes, session.state);
      wards.trigger(changes);
    }
    syncProps(physics, view.props);
    effects.update(session.state, now / 1000, dt);
    wards.update(session.state, dt);
    const p = hud.currentPreview;
    glow.update(session.state, now / 1000, hud.energyDisplay !== 'bar', p?.ok ? { casterId: session.playerId, drop: p.energyBefore - p.energyAfter } : null);
    const t = hud.targetingView;
    highlighter.update(t, now / 1000);
    ghost.update(t.active || p?.ok ? p : null, session.state, session.playerId, t.aimAt);
    rig.update(dt, aspect());
    renderer.render(view.scene, rig.camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  window.__magic = {
    ready: true,
    settle: (steps = TUNING.physics3d.settleSteps) => {
      physics.stepMany(steps);
      syncProps(physics, view.props);
    },
    rotate: (dir, instant = true) => rig.rotate(dir, instant),
    zoom: (f) => rig.zoomBy(f),
    render,
    session,
    place: (id, x, y) => {
      // Debug only: move a mage for screenshots and checks.
      const c = session.state.casters.find((m) => m.id === id);
      if (!c) return;
      c.position = { x, y };
      syncWorn(session.state);
      animator.reset();
      hud.refresh();
    },
    screenOf: (id) => {
      const t = hud.targetingView;
      const pts = projectCandidates(view, rig.camera, renderer.domElement, [id], t.aims.includes(id) ? [id] : []);
      return pts[0] ? { x: pts[0].x, y: pts[0].y } : null;
    },
    drawCalls: () => {
      render();
      return renderer.info.render.calls;
    },
    frameTime: (frames = 60) => {
      const t0 = performance.now();
      for (let k = 0; k < frames; k++) render();
      return (performance.now() - t0) / frames;
    },
  };
}

void start();
