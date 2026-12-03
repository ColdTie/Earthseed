import RAPIER from '@dimforge/rapier3d-compat';
import { BURNING_VILLAGE, BURNING_VILLAGE_ARENA as VILLAGE, BURNING_VILLAGE_PREFIGHT } from './data/scenarios/burningVillage';
import { WorldFx } from './render/world';
import { TUNING } from './data/tuning';
import { RUNE_REGISTRY } from './data/runes';
import { GameSession } from './game/session';
import { Hud } from './ui/hud';
import { SigilStore, type KeyValueStore } from './ui/sigilStore';
import { GlowLayer } from './render/glow';
import { Highlighter } from './render/highlight';
import { Ghost } from './render/ghost';
import { groundPoint, projectCandidates } from './render/picker';
import { MoveGuide } from './render/moveGuide';
import { Floaters } from './render/floaters';
import { moveReach } from './engine';
import { describeThing } from './ui/inspect';
import { actionsOn } from './engine/targeting';
import { upcomingBeats } from './engine/crisis';
import { pickAt } from './ui/picking';
import './ui/styles.css';
import { buildTerrain, surfaceHeight } from './world/layout';
import * as THREE from 'three';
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
      screenOfPoint(x: number, y: number): { x: number; y: number };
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

  const session = new GameSession({ setup: BURNING_VILLAGE, prefight: BURNING_VILLAGE_PREFIGHT });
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
  const floaters = new Floaters(view, () => rig.camera, renderer.domElement);
  const worldFx = new WorldFx(VILLAGE, terrain, view, session.state);
  view.scene.add(worldFx.group);
  const moveGuide = new MoveGuide(VILLAGE, terrain);
  view.scene.add(moveGuide.group);
  const tip = document.createElement('div');
  tip.className = 'move-tip';
  tip.style.display = 'none';
  document.body.append(tip);
  let hover: { x: number; y: number } | null = null;

  const candidatesOnScreen = () => {
    const t = hud.targetingView;
    return t.active ? projectCandidates(view, rig.camera, renderer.domElement, t.targets, t.aims) : [];
  };
  /** Every mage and visible object, for the hover card. Grass only once it burns, so it doesn't crowd the rest. */
  const thingsOnScreen = () => {
    const s = session.state;
    const objects = s.objects.filter((o) => !o.wornBy && !o.destroyed && (o.kind !== 'grass' || !!o.burning)).map((o) => o.id);
    const mages = s.casters.map((c) => c.id);
    return projectCandidates(view, rig.camera, renderer.domElement, objects, mages);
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
    else {
      hud.overlap.hide();
      // A spell aimed at a spot (air, a gust, where to hold a lift): the ground click is the aim.
      if (hud.targetingView.wantsSpot) {
        const p = groundPoint(view, rig.camera, renderer.domElement, e.clientX, e.clientY);
        if (p) hud.pickSpot(p);
        return;
      }
      // Nothing being built: a click on a thing lists what you can do to it…
      if (hud.idle) {
        const thing = pickAt(thingsOnScreen(), { x: e.clientX, y: e.clientY }, TUNING.ui.pickRadiusPx)[0];
        if (thing && hud.openThing(thing.id, e.clientX, e.clientY)) {
          tip.style.display = 'none';
          return;
        }
      }
      // …and a ground click walks there (and can be redone until you act).
      if (hud.idle) {
        const p = groundPoint(view, rig.camera, renderer.domElement, e.clientX, e.clientY);
        if (p) {
          const r = session.move(p);
          if (!r.ok) hud.say(r.error);
        }
      }
    }
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    // Building a spell: preview it at the mouse, and say what a click would do.
    if (!hud.idle) {
      hover = null;
      const under = pickAt(candidatesOnScreen(), { x: e.clientX, y: e.clientY }, TUNING.ui.pickRadiusPx)[0]?.id ?? null;
      hud.hover(under, groundPoint(view, rig.camera, renderer.domElement, e.clientX, e.clientY));
      const text = hud.hoverText;
      tip.style.display = text ? 'block' : 'none';
      tip.className = 'move-tip spell-tip';
      if (text) tip.textContent = text;
      tip.style.left = `${e.clientX + 16}px`;
      tip.style.top = `${e.clientY + 14}px`;
      return;
    }
    hud.hover(null, null);
    hover = groundPoint(view, rig.camera, renderer.domElement, e.clientX, e.clientY);
    // Over a thing: say what it is and its state (no spell being built).
    const thing = pickAt(thingsOnScreen(), { x: e.clientX, y: e.clientY }, TUNING.ui.pickRadiusPx)[0]?.id ?? null;
    const about = thing ? describeThing(session.state, thing, session.playerId) : null;
    const card = about && thing && session.isPlayersTurn && actionsOn(session.state, session.playerId, thing).length > 0 ? `${about} · click to act` : about;
    if (card) {
      tip.style.display = 'block';
      tip.className = 'move-tip spell-tip';
      tip.textContent = card;
      tip.style.left = `${e.clientX + 16}px`;
      tip.style.top = `${e.clientY + 14}px`;
      return;
    }
    if (!hover) {
      tip.style.display = 'none';
      return;
    }
    const check = session.canMove(hover);
    tip.style.display = check.ok ? 'none' : 'block';
    tip.className = `move-tip${check.ok ? '' : ' bad'}`;
    if (!check.ok) tip.textContent = check.reason;
    tip.style.left = `${e.clientX + 14}px`;
    tip.style.top = `${e.clientY + 10}px`;
  });
  renderer.domElement.addEventListener('pointerleave', () => {
    hover = null;
    hud.hover(null, null);
    tip.style.display = 'none';
  });
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    hud.cancel();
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
    floaters.update(session.state);
    worldFx.update(session.state, now / 1000, dt);
    worldFx.showSpot(hud.targetingView.wantsSpot ? hud.targetingView.at : null);
    const st = session.state;
    const nextFires = st.phase === 'combat'
      ? upcomingBeats(st).filter((b) => b.round === st.round + 1).flatMap((b) => b.effects.flatMap((e) => (e.kind === 'ignite' ? [{ at: e.at, radius: e.radius }] : [])))
      : [];
    worldFx.showForecast(nextFires, now / 1000);
    if (hud.idle && !animator.busy) {
      const me = session.player;
      const start = session.state.turnStart?.casterId === me.id ? session.state.turnStart.position : me.position;
      moveGuide.showReach(start, moveReach(me));
      moveGuide.showHover(me.position, hover, hover ? session.canMove(hover).ok : false);
    } else {
      moveGuide.hide();
      if (hud.idle || !session.isPlayersTurn) tip.style.display = 'none';
    }
    const p = hud.currentPreview;
    glow.update(session.state, now / 1000, hud.energyDisplay !== 'bar', p?.ok ? { casterId: session.playerId, drop: p.energyBefore - p.energyAfter } : null);
    const t = hud.targetingView;
    highlighter.update(t, now / 1000);
    ghost.update(t.active || p?.ok ? p : null, session.state, session.playerId);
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
    screenOfPoint: (x, y) => {
      const v = new THREE.Vector3(x, surfaceHeight(VILLAGE, terrain, { x, y }), y).project(rig.camera);
      const rect = renderer.domElement.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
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
