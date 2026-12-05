import { TUNING } from '../data/tuning';
import { dist, enterCircle } from './geometry';
import type { Arena, Tree, Vec2 } from './types';

/**
 * What a lantern lights. The light reaches `TUNING.night.lanternReach` in every direction and stops at
 * the first tree trunk in its way, so every trunk throws a shadow away from the lantern. Bodies throw
 * none. A spot counts as lit when the point where a man stands is lit.
 */

/** The trunk that keeps the light at `from` off the point `p`, or null if none does. */
export function shadeOf(arena: Arena, from: Vec2, p: Vec2): Tree | null {
  let best: Tree | null = null;
  let bestT = Infinity;
  for (const tree of arena.trees) {
    const t = enterCircle(from, p, tree.pos, tree.radius);
    if (t !== null && t < bestT) {
      bestT = t;
      best = tree;
    }
  }
  return best;
}

export const inReach = (from: Vec2, p: Vec2): boolean => dist(from, p) <= TUNING.night.lanternReach;

/** Is `p` lit by a lantern at `from`: within its reach, with no trunk in between. */
export const isLit = (arena: Arena, from: Vec2, p: Vec2): boolean => inReach(from, p) && shadeOf(arena, from, p) === null;

/** How far the light from `from` reaches along the bearing `angle`: its reach, a trunk, or the tile's edge. */
export function lightRun(arena: Arena, from: Vec2, angle: number): number {
  const reach = TUNING.night.lanternReach;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let run: number = reach;
  const end = { x: from.x + dx * reach, y: from.y + dy * reach };
  for (const tree of arena.trees) {
    const t = enterCircle(from, end, tree.pos, tree.radius);
    if (t !== null) run = Math.min(run, t * reach);
  }
  // The ground ends at the tile's edge.
  if (dx > 1e-9) run = Math.min(run, (arena.maxX - from.x) / dx);
  if (dx < -1e-9) run = Math.min(run, (arena.minX - from.x) / dx);
  if (dy > 1e-9) run = Math.min(run, (arena.maxY - from.y) / dy);
  if (dy < -1e-9) run = Math.min(run, (arena.minY - from.y) / dy);
  return Math.max(0, run);
}

/**
 * The lit ground around a lantern at `from`, as an outline seen from the lantern: a point on every
 * bearing, with extra bearings just either side of each trunk so the shadows' edges come out sharp.
 * `rays` sets the plain bearings around the circle.
 */
export function litOutline(arena: Arena, from: Vec2, rays = 96): Vec2[] {
  const reach = TUNING.night.lanternReach;
  const angles: number[] = [];
  for (let k = 0; k < rays; k++) angles.push((k / rays) * Math.PI * 2);
  const eps = 1e-4;
  for (const tree of arena.trees) {
    const d = dist(from, tree.pos);
    if (d <= tree.radius || d - tree.radius > reach) continue;
    const mid = Math.atan2(tree.pos.y - from.y, tree.pos.x - from.x);
    const half = Math.asin(Math.min(1, tree.radius / d));
    for (const a of [mid - half, mid + half]) angles.push(a - eps, a + eps);
  }
  const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return [...new Set(angles.map(norm))]
    .sort((a, b) => a - b)
    .map((a) => {
      const run = lightRun(arena, from, a);
      return { x: from.x + Math.cos(a) * run, y: from.y + Math.sin(a) * run };
    });
}
