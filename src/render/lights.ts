import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import { TUNING } from '../data/tuning';

/** Warm sky fill plus a low warm sun with soft shadows. */
export function buildLights(extent: number): THREE.Object3D[] {
  const S = TUNING.scene;
  const hemi = new THREE.HemisphereLight(PALETTE.sky, PALETTE.groundBounce, S.hemiIntensity);
  const sun = new THREE.DirectionalLight(PALETTE.sun, S.sunIntensity);
  const d = new THREE.Vector3(S.sunDirection.x, S.sunDirection.y, S.sunDirection.z).normalize();
  sun.position.copy(d.multiplyScalar(40));
  sun.castShadow = true;
  sun.shadow.mapSize.set(S.shadowMapSize, S.shadowMapSize);
  const cam = sun.shadow.camera;
  cam.left = -extent;
  cam.right = extent;
  cam.top = extent;
  cam.bottom = -extent;
  cam.near = 1;
  cam.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  return [hemi, sun, sun.target];
}
