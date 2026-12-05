import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import { castPush, idle, strike, walk, type Stance } from './anim';
import { buildAbel, setGemGlow } from './models/abel';
import { buildBranch, buildFamily, buildMage, buildShell, buildSoldier } from './models/people';
import { blendToward, type Rig } from './models/rig';
import { createRenderer, fitRenderer } from './renderer';

/**
 * ?view=models: every figure on a slow turntable, for judging the look.
 * ?view=abel: Abel alone, close up, cycling through his poses.
 */
const params0 = () => new URLSearchParams(location.search);

export function startViewer(container: HTMLElement, solo: boolean): void {
  const renderer = createRenderer(container);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(solo ? 26 : 30, container.clientWidth / container.clientHeight, 0.1, 100);
  scene.add(new THREE.HemisphereLight(PALETTE.sky, PALETTE.groundBounce, 1.5));
  const sun = new THREE.DirectionalLight(PALETTE.sun, 2.6);
  sun.position.set(-4, 8, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#cfe3ff', 0.7);
  rim.position.set(5, 6, -8);
  scene.add(rim);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(solo ? 1.6 : 9, 40), new THREE.MeshStandardMaterial({ color: PALETTE.grass, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const abel = buildAbel();
  const branch = buildBranch();
  abel.grip.add(branch);
  if (params0().get('shell') !== '0') branch.add(buildShell());
  const figures: { rig: Rig; stance: Stance }[] = [{ rig: abel.rig, stance: 'abelArmed' }];
  if (!solo) {
    figures.push(
      { rig: buildSoldier('rearguard').rig, stance: 'soldierSword' },
      { rig: buildSoldier('sergeant').rig, stance: 'soldierSword' },
      { rig: buildSoldier('spearman').rig, stance: 'soldierSpear' },
      { rig: buildMage(), stance: 'mage' },
      { rig: buildFamily('father'), stance: 'father' },
      { rig: buildFamily('mother'), stance: 'mother' },
      { rig: buildFamily('sister'), stance: 'sister' },
    );
  }
  figures.forEach((f, i) => {
    const x = solo ? 0 : (i - (figures.length - 1) / 2) * 1.1;
    f.rig.root.position.set(x, 0, 0);
    scene.add(f.rig.root);
  });

  const params = new URLSearchParams(location.search);
  const fixedYaw = params.has('yaw') ? Number(params.get('yaw')) : null;
  const pose = params.get('pose');
  if (params.has('close')) {
    camera.position.set(0, 1.62, 1.1);
    camera.lookAt(0, 1.55, 0);
  } else if (solo) {
    camera.position.set(0, 1.25, 4.4);
    camera.lookAt(0, 0.9, 0);
  } else {
    camera.position.set(0, 2.2, 9.5);
    camera.lookAt(0, 0.85, 0);
  }

  const clock = new THREE.Clock();
  let t = 0;
  const frame = () => {
    const dt = Math.min(0.05, clock.getDelta());
    t += dt;
    for (const f of figures) {
      f.rig.root.rotation.y = fixedYaw ?? t * 0.4;
      let p = idle(f.stance, t);
      if (f.rig === abel.rig && pose) {
        if (pose === 'strike') p = strike((t % 1.4) / 1.4, 'branch');
        if (pose === 'push') p = castPush(Math.min(1, (t % 1.6) / 1.0));
        if (pose === 'walk') p = walk('abelArmed', t * 7);
      }
      blendToward(f.rig, p, dt, 14);
    }
    setGemGlow(abel, 0.8, t);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  addEventListener('resize', () => {
    fitRenderer(renderer, container);
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
  });
  (window as unknown as { __ready: boolean }).__ready = true;
  frame();
}
