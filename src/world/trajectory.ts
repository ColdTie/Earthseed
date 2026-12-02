import { TUNING } from '../data/tuning';
import type { Point } from '../data/arenas/types';
import type { Vec3 } from './layout';

const G = TUNING.physics.gravity;

/** Ballistic-looking arc from `from` to `to`; the apex rises with speed. */
export function throwArc(from: Vec3, to: Vec3, speed: number, segments: number = TUNING.ui.ghostSegments): Vec3[] {
  const apex = Math.min(6, 0.3 + (speed * speed) / (8 * G));
  const pts: Vec3[] = [];
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    pts.push({
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t + 4 * apex * t * (1 - t),
      z: from.z + (to.z - from.z) * t,
    });
  }
  return pts;
}

/** Range of an unaimed throw at the tuning launch angle, capped. */
export function flingRange(speed: number): number {
  const a = (TUNING.ui.flingAngleDeg * Math.PI) / 180;
  return Math.min(TUNING.ui.flingMaxRange, (speed * speed * Math.sin(2 * a)) / G);
}

/** Arc for an object flung with no aim: it flies along `direction` (tile coordinates). */
export function flingArc(from: Vec3, direction: Point, speed: number, groundY = 0): Vec3[] {
  const len = Math.hypot(direction.x, direction.y) || 1;
  const r = flingRange(speed);
  const to = { x: from.x + (direction.x / len) * r, y: groundY, z: from.z + (direction.y / len) * r };
  return throwArc(from, to, speed);
}

/** Straight line up to the hold height. */
export function liftLine(at: Vec3, height: number): Vec3[] {
  return [at, { x: at.x, y: at.y + height, z: at.z }];
}

/** Ground-level slide from one point to another, lifted a touch so it draws above the grass. */
export function slidePath(from: Vec3, to: Vec3, lift = 0.08): Vec3[] {
  return [
    { x: from.x, y: from.y + lift, z: from.z },
    { x: to.x, y: to.y + lift, z: to.z },
  ];
}
