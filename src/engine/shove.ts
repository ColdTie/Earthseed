import { TUNING } from '../data/tuning';
import { inRiver, isObstacle, onTile } from './arena';
import { bodyCost, launchRaw } from './body';
import { add, dist, enterCircle, norm, scale, sub } from './geometry';
import type { FightState, ShoveOutcome, Vec2 } from './types';

/** Launch speed for a force setting in [0, 1]. */
export function pushSpeed(force: number): number {
  const P = TUNING.push;
  const f = Math.min(1, Math.max(0, force));
  return P.minSpeed + (P.maxSpeed - P.minSpeed) * f;
}

/** How far a body launched at `speed` slides and tumbles before friction stops it. */
export function slideDistance(speed: number): number {
  return (speed * speed) / (2 * TUNING.physics.slideFriction * TUNING.physics.gravity);
}

/** What a pressure blast on a body of `massKg` at `force` costs Abel, in joules. */
export function pushCost(massKg: number, force: number): number {
  return bodyCost(launchRaw(massKg, pushSpeed(force)));
}

export interface ShoveTrace {
  from: Vec2;
  to: Vec2;
  outcome: ShoveOutcome;
  /** The tree or person it hit. */
  other?: string;
  /** Metres travelled. */
  distance: number;
}

/**
 * Trace a body shoved from `from` in direction `dir` for `distance` metres.
 * It stops at the first tree or standing person, drops into the river, or goes over the tile edge.
 */
export function traceShove(state: FightState, targetId: string, from: Vec2, dir: Vec2, distance: number): ShoveTrace {
  const R = TUNING.move.personRadius;
  const d = norm(dir);
  const end = add(from, scale(d, distance));
  let best: { t: number; outcome: ShoveOutcome; other?: string } | null = null;
  const consider = (t: number | null, outcome: ShoveOutcome, other?: string) => {
    if (t !== null && (!best || t < best.t)) best = other === undefined ? { t, outcome } : { t, outcome, other };
  };
  for (const tree of state.arena.trees) consider(enterCircle(from, end, tree.pos, tree.radius + R), 'tree', tree.id);
  for (const a of state.actors) {
    if (a.id === targetId || a.kind === 'abel' || !isObstacle(a)) continue;
    consider(enterCircle(from, end, a.pos, 2 * R), 'collide', a.id);
  }
  // River and edge: march along the line.
  const steps = Math.ceil(distance / 0.05);
  for (let i = 1; i <= steps; i++) {
    const t = Math.min(1, (i * 0.05) / distance);
    const p = add(from, scale(d, distance * t));
    if (inRiver(state.arena, p)) {
      consider(t, 'river');
      break;
    }
    if (!onTile(state.arena, p)) {
      consider(t, 'edge');
      break;
    }
  }
  const hit = best as { t: number; outcome: ShoveOutcome; other?: string } | null;
  if (hit) {
    // Into the river or over the edge the body keeps going a little, out of reach.
    const extra = hit.outcome === 'river' || hit.outcome === 'edge' ? 0.6 : 0;
    const to = add(from, scale(d, distance * hit.t + extra));
    const base = { from, to, outcome: hit.outcome, distance: dist(from, to) };
    return hit.other === undefined ? base : { ...base, other: hit.other };
  }
  const outcome: ShoveOutcome = distance >= TUNING.push.knockdownDistance ? 'knockedDown' : 'moved';
  return { from, to: end, outcome, distance };
}

/** Direction of a pressure blast: straight away from Abel. */
export function pushDirection(abelPos: Vec2, targetPos: Vec2): Vec2 {
  return norm(sub(targetPos, abelPos));
}
