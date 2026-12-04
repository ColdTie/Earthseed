import { TUNING } from '../data/tuning';
import { actor, inRiver, isObstacle, onTile } from './arena';
import { abel, bodyCost, launchRaw } from './body';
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
 * It stops at the first tree or standing soldier, drops into the river, or goes over the tile edge.
 * Abel's family are never a weapon: a body flung toward them comes down at their feet instead.
 */
export function traceShove(state: FightState, targetId: string, from: Vec2, dir: Vec2, distance: number): ShoveTrace {
  const R = TUNING.move.personRadius;
  const d = norm(dir);
  const end = add(from, scale(d, distance));
  type Stop = ShoveOutcome | 'family';
  let best: { t: number; outcome: Stop; other?: string } | null = null;
  const consider = (t: number | null, outcome: Stop, other?: string) => {
    if (t !== null && (!best || t < best.t)) best = other === undefined ? { t, outcome } : { t, outcome, other };
  };
  for (const tree of state.arena.trees) consider(enterCircle(from, end, tree.pos, tree.radius + R), 'tree', tree.id);
  for (const a of state.actors) {
    if (a.id === targetId || a.kind === 'abel' || !isObstacle(a)) continue;
    consider(enterCircle(from, end, a.pos, 2 * R), a.kind === 'family' ? 'family' : 'collide', a.id);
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
  const hit = best as { t: number; outcome: Stop; other?: string } | null;
  if (hit) {
    if (hit.outcome === 'family') {
      // He lands short of them, as if the ground ran out: no collision, nobody else hurt.
      const travelled = distance * hit.t;
      const outcome: ShoveOutcome = travelled >= TUNING.push.knockdownDistance ? 'knockedDown' : 'moved';
      return { from, to: add(from, scale(d, travelled)), outcome, distance: travelled };
    }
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

/** Whether a blast at `force` is hard enough to knock a man out cold. */
export function knocksOut(force: number): boolean {
  return pushSpeed(force) >= TUNING.push.knockoutSpeed - 1e-9;
}

/** The least force, in [0, 1], that knocks a man out: the mark on the slider. */
export function knockoutForce(): number {
  const P = TUNING.push;
  return Math.min(1, Math.max(0, (P.knockoutSpeed - P.minSpeed) / (P.maxSpeed - P.minSpeed)));
}

export interface PushTrace extends ShoveTrace {
  /** Hard enough to knock him out where he lands. The river and the bank take him either way. */
  knockout: boolean;
}

/** Where a pressure blast from Abel at `force` sends a body, and whether it knocks him out. */
export function tracePush(state: FightState, targetId: string, force: number): PushTrace {
  const target = actor(state, targetId);
  const tr = traceShove(state, targetId, target.pos, pushDirection(abel(state).pos, target.pos), slideDistance(pushSpeed(force)));
  return { ...tr, knockout: knocksOut(force) && tr.outcome !== 'river' && tr.outcome !== 'edge' };
}
