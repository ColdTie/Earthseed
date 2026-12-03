/**
 * Smoke, steam and fog. A cloud blocks sight: nobody can target what is inside one,
 * or anything on the far side of one. Clouds drift with the wind and thin away.
 */
import { TUNING } from '../data/tuning';
import type { Cloud, Encounter, Vec2 } from './types';
import { distanceToSegment } from './geometry';
import { newId, log } from './log';
import { recordEvent } from './hazards';

const R = TUNING.reactions;

/**
 * Whether the straight line from `from` to `to` is clear of every cloud.
 * A fire still glows through its own smoke, so smoke never hides `targetId` if it feeds it.
 */
export function canSee(state: Encounter, from: Vec2, to: Vec2, targetId?: string): boolean {
  return !blockingCloud(state, from, to, targetId);
}

/** The first cloud on the line from `from` to `to`, if any. */
export function blockingCloud(state: Encounter, from: Vec2, to: Vec2, targetId?: string): Cloud | null {
  for (const c of state.clouds) {
    if (targetId && c.sourceId === targetId && c.kind === 'smoke') continue;
    if (distanceToSegment(c.position, from, to) < c.radius) return c;
  }
  return null;
}

export function addCloud(state: Encounter, kind: Cloud['kind'], position: Vec2, radius: number, rounds: number, sourceId?: string): Cloud {
  const cloud: Cloud = { id: newId(state, kind), kind, position: { ...position }, radius, rounds, ...(sourceId ? { sourceId } : {}) };
  state.clouds.push(cloud);
  recordEvent(state, { type: 'cloud', id: cloud.id });
  return cloud;
}

/** Burn off or lift away every cloud whose edge is within `radius` of `p`. Returns how many cleared. */
export function clearClouds(state: Encounter, p: Vec2, radius: number): number {
  const before = state.clouds.length;
  state.clouds = state.clouds.filter((c) => Math.hypot(c.position.x - p.x, c.position.y - p.y) > radius + c.radius * 0.5);
  return before - state.clouds.length;
}

/** A gust along `from → from + dir·length` pushes clouds in its lane further along. */
export function blowClouds(state: Encounter, from: Vec2, dir: Vec2, length: number, halfWidth: number, shift: number): number {
  const to = { x: from.x + dir.x * length, y: from.y + dir.y * length };
  let n = 0;
  for (const c of state.clouds) {
    if (distanceToSegment(c.position, from, to) > halfWidth + c.radius) continue;
    c.position = { x: c.position.x + dir.x * shift, y: c.position.y + dir.y * shift };
    // A cloud that has been torn apart by the wind gets thinner.
    c.rounds = Math.max(0, c.rounds - 1);
    n++;
  }
  // A cloud blown off the tile, or thinned to nothing, is gone.
  state.clouds = state.clouds.filter((c) => c.rounds > 0 && Math.abs(c.position.x) <= state.tile.width / 2 + c.radius && Math.abs(c.position.y) <= state.tile.depth / 2 + c.radius);
  return n;
}

/** Every burning wood thing sends up smoke just downwind of it. */
export function feedSmoke(state: Encounter): void {
  const w = Math.hypot(state.wind.x, state.wind.y);
  const off = w > 0 ? { x: (state.wind.x / w) * R.smokeOffset, y: (state.wind.y / w) * R.smokeOffset } : { x: 0, y: 0 };
  for (const o of state.objects) {
    if (!o.burning || o.destroyed || o.material !== 'wood') continue;
    const at = { x: o.position.x + off.x, y: o.position.y + off.y };
    const existing = state.clouds.find((c) => c.kind === 'smoke' && c.sourceId === o.id);
    if (existing) {
      existing.position = at;
      existing.rounds = R.smokeLinger + 1;
    } else {
      addCloud(state, 'smoke', at, R.smokeRadius, R.smokeLinger + 1, o.id);
    }
  }
}

/** End of a round: clouds drift with the wind and thin away. */
export function tickClouds(state: Encounter): void {
  for (const c of state.clouds) {
    c.position = { x: c.position.x + state.wind.x, y: c.position.y + state.wind.y };
    c.rounds -= 1;
  }
  const gone = state.clouds.filter((c) => c.rounds <= 0);
  state.clouds = state.clouds.filter((c) => c.rounds > 0);
  if (gone.some((c) => c.kind !== 'smoke')) log(state, null, `The ${gone.find((c) => c.kind !== 'smoke')!.kind} thins away.`);
}
