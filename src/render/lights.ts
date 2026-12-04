import * as THREE from 'three';
import { LOOK } from '../data/look';
import { PALETTE } from '../data/palette';

/** Warm sky fill, a low warm sun with soft shadows, and a cool rim from behind. */
export function buildLights(extent: number): THREE.Object3D[] {
  const L = LOOK.light;
  const hemi = new THREE.HemisphereLight(PALETTE.sky, PALETTE.groundBounce, L.hemiIntensity);
  const sun = new THREE.DirectionalLight(PALETTE.sun, L.sunIntensity);
  const d = new THREE.Vector3(L.sunDirection.x, L.sunDirection.y, L.sunDirection.z).normalize();
  sun.position.copy(d.multiplyScalar(40));
  sun.castShadow = true;
  sun.shadow.mapSize.set(L.shadowMapSize, L.shadowMapSize);
  const cam = sun.shadow.camera;
  cam.left = -extent;
  cam.right = extent;
  cam.top = extent;
  cam.bottom = -extent;
  cam.near = 1;
  cam.far = 90;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  const rim = new THREE.DirectionalLight('#cfe3ff', 0.5);
  rim.position.set(20, 18, -30);
  return [hemi, sun, sun.target, rim];
}
