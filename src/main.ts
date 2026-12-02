import RAPIER from '@dimforge/rapier3d-compat';
import { VILLAGE } from './data/arenas/village';
import { SAMPLE_ENCOUNTER } from './data/casters';
import { TUNING } from './data/tuning';
import { createEncounter } from './engine';
import { buildTerrain } from './world/layout';
import { createPhysics } from './physics/world';
import { createRenderer } from './render/renderer';
import { buildScene } from './render/scene';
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
      drawCalls(): number;
      frameTime(frames?: number): number;
    };
  }
}

async function start(): Promise<void> {
  const container = document.getElementById('stage');
  if (!container) return;
  await RAPIER.init();

  const encounter = createEncounter(SAMPLE_ENCOUNTER);
  const terrain = buildTerrain(VILLAGE);
  const physics = createPhysics(RAPIER, VILLAGE, terrain);
  const view = buildScene(VILLAGE, terrain, encounter);
  const renderer = createRenderer(container);
  const rig = new CameraRig(view.bounds);

  const aspect = () => container.clientWidth / Math.max(1, container.clientHeight);
  const render = () => {
    rig.update(0, aspect());
    renderer.render(view.scene, rig.camera);
  };

  window.addEventListener('resize', () => renderer.setSize(container.clientWidth, container.clientHeight));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'q' || e.key === 'Q') rig.rotate(-1);
    if (e.key === 'e' || e.key === 'E') rig.rotate(1);
  });
  container.addEventListener('wheel', (e) => {
    e.preventDefault();
    rig.zoomBy(e.deltaY < 0 ? TUNING.scene.zoomStep : 1 / TUNING.scene.zoomStep);
  }, { passive: false });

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
    syncProps(physics, view.props);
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
