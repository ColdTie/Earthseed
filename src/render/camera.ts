import * as THREE from 'three';
import { TUNING } from '../data/tuning';
import type { Vec3 } from '../world/layout';

const DEG = Math.PI / 180;

export interface ViewBasis {
  forward: Vec3; // from target toward the camera
  right: Vec3;
  up: Vec3;
}

/** Camera basis for an orbit at `yaw` (around +Y) and `pitch` (above the horizon). */
export function viewBasis(yaw: number, pitch: number): ViewBasis {
  const forward = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  // up = forward × right
  const up = {
    x: forward.y * right.z - forward.z * right.y,
    y: forward.z * right.x - forward.x * right.z,
    z: forward.x * right.y - forward.y * right.x,
  };
  return { forward, right, up };
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

export interface Frustum {
  halfWidth: number;
  halfHeight: number;
  /** World point at the centre of the view. */
  target: Vec3;
}

/** Smallest orthographic frustum (at the given aspect) that holds every point, plus a margin. */
export function fitFrustum(points: Vec3[], yaw: number, pitch: number, aspect: number, margin: number): Frustum {
  const b = viewBasis(yaw, pitch);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of points) {
    const u = dot(p, b.right);
    const v = dot(p, b.up);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  let hw = ((maxU - minU) / 2) * margin;
  let hh = ((maxV - minV) / 2) * margin;
  if (hw / hh < aspect) hw = hh * aspect;
  else hh = hw / aspect;
  const cu = (maxU + minU) / 2;
  const cv = (maxV + minV) / 2;
  return {
    halfWidth: hw,
    halfHeight: hh,
    target: { x: b.right.x * cu + b.up.x * cv, y: b.right.y * cu + b.up.y * cv, z: b.right.z * cu + b.up.z * cv },
  };
}

/** Ease-in-out between 0 and 1. */
export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Yaw for rotation step `k` (any integer): 45° + k·90°. */
export function yawForStep(k: number): number {
  return (TUNING.scene.cameraYawDeg + k * 90) * DEG;
}

/** Isometric camera rig: zoom, 90° rotation steps with easing, and fitting the tile. */
export class CameraRig {
  readonly camera: THREE.OrthographicCamera;
  private step = 0;
  private fromYaw = yawForStep(0);
  private yaw = yawForStep(0);
  private t = 1;
  private zoomLevel = 1;

  constructor(private readonly bounds: Vec3[]) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  }

  get currentYaw(): number {
    return this.yaw;
  }

  rotate(dir: 1 | -1, instant = false): void {
    this.fromYaw = this.yaw;
    this.step += dir;
    this.t = instant ? 1 : 0;
    if (instant) this.yaw = yawForStep(this.step);
  }

  zoomBy(factor: number): void {
    const { zoomMin, zoomMax } = TUNING.scene;
    this.zoomLevel = Math.min(zoomMax, Math.max(zoomMin, this.zoomLevel * factor));
  }

  get zoom(): number {
    return this.zoomLevel;
  }

  update(dt: number, aspect: number): void {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / TUNING.scene.rotateEaseSeconds);
      const to = yawForStep(this.step);
      this.yaw = this.fromYaw + (to - this.fromYaw) * smoothstep(this.t);
    }
    const pitch = TUNING.scene.cameraPitchDeg * DEG;
    const f = fitFrustum(this.bounds, this.yaw, pitch, aspect, TUNING.scene.fitMargin);
    const b = viewBasis(this.yaw, pitch);
    const cam = this.camera;
    cam.left = -f.halfWidth;
    cam.right = f.halfWidth;
    cam.top = f.halfHeight;
    cam.bottom = -f.halfHeight;
    cam.zoom = this.zoomLevel;
    const dist = 60;
    // Look a little below the tile's centre, so the tile sits higher on screen, above the spell circle.
    const lift = f.halfHeight * TUNING.scene.viewLift * 2;
    const t = { x: f.target.x - b.up.x * lift, y: f.target.y - b.up.y * lift, z: f.target.z - b.up.z * lift };
    cam.position.set(t.x + b.forward.x * dist, t.y + b.forward.y * dist, t.z + b.forward.z * dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(t.x, t.y, t.z);
    cam.updateProjectionMatrix();
  }
}
