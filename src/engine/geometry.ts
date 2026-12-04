import type { Vec2 } from './types';

export const v2 = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Unit vector, or +x for a zero vector. */
export function norm(a: Vec2): Vec2 {
  const l = len(a);
  return l < 1e-9 ? { x: 1, y: 0 } : { x: a.x / l, y: a.y / l };
}

/** Heading in radians from `a` toward `b`. */
export const heading = (a: Vec2, b: Vec2): number => Math.atan2(b.y - a.y, b.x - a.x);

/**
 * Where a point moving from `a` to `b` first touches the circle (c, r), as a fraction of the way.
 * Null if it never does, or if it starts inside (it is already touching and may move away).
 */
export function enterCircle(a: Vec2, b: Vec2, c: Vec2, r: number): number | null {
  const d = sub(b, a);
  const f = sub(a, c);
  const A = d.x * d.x + d.y * d.y;
  const C = f.x * f.x + f.y * f.y - r * r;
  if (C <= 0) return null;
  if (A < 1e-12) return null;
  const B = 2 * (f.x * d.x + f.y * d.y);
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t >= 0 && t <= 1 ? t : null;
}
