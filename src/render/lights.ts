import * as THREE from 'three';
import { LOOK } from '../data/look';
import { PALETTE } from '../data/palette';

/**
 * By day: warm sky fill, a low warm sun with soft shadows, and a cool rim from behind. At night: a
 * deep blue sky fill, a cold high moon with soft shadows, and a faint moonlit rim. The fire and the
 * lantern bring their own lights.
 */
export function buildLights(extent: number, night = false): THREE.Object3D[] {
  if (night) return nightLights(extent);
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

function nightLights(extent: number): THREE.Object3D[] {
  const L = LOOK.light;
  const N = LOOK.night;
  const hemi = new THREE.HemisphereLight(PALETTE.nightSky, PALETTE.nightGround, N.hemiIntensity);
  const moon = new THREE.DirectionalLight(PALETTE.moon, N.moonIntensity);
  moon.position.copy(new THREE.Vector3(N.moonDirection.x, N.moonDirection.y, N.moonDirection.z).normalize().multiplyScalar(40));
  moon.castShadow = true;
  moon.shadow.mapSize.set(L.shadowMapSize, L.shadowMapSize);
  const cam = moon.shadow.camera;
  cam.left = -extent;
  cam.right = extent;
  cam.top = extent;
  cam.bottom = -extent;
  cam.near = 1;
  cam.far = 90;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.02;
  moon.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(PALETTE.moon, N.rimIntensity);
  rim.position.set(-20, 18, 30);
  return [hemi, moon, moon.target, rim];
}
