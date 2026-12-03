/**
 * Walking. Free (no energy): the only limit is reach from where the turn began.
 * Straight paths only; every point along the way must be walkable.
 */
import { TUNING } from '../data/tuning';
import type { Caster, Encounter, Vec2 } from './types';
import { inRotatedRect } from './geometry';
import { inRiver, isFrozen } from './hazards';
import { isHotPlate } from './world';
import { distance } from './physics';
import { isOffTile } from './knockout';

const M = TUNING.movement;

export type WalkCheck = { ok: true } | { ok: false; reason: string };

/** How far this mage may be from where its turn began. Soaked mages are sluggish. */
export function moveReach(caster: Caster): number {
  return M.reach * (caster.soakedTurns > 0 ? M.soakedShare : 1);
}

/** Why a single point is not walkable for `moverId` (null if it is fine). */
export function blockedAt(state: Encounter, p: Vec2, moverId: string): string | null {
  const r = M.bodyRadius;
  if (isOffTile(state.tile, { x: p.x + Math.sign(p.x) * r, y: p.y + Math.sign(p.y) * r })) return 'off the tile';
  if (inRiver(state, p)) return 'the river (cross by the bridge)';
  for (const o of state.obstacles) {
    if (inRotatedRect(p, o.center, o.halfX, o.halfY, o.rotation, r)) return 'a house';
  }
  for (const o of state.objects) {
    if (isHotPlate(o) && distance(p, o.position) < (o.radius ?? 0.3) + r) return `the hot ${o.name ?? o.id}`;
    if (o.destroyed || o.wornBy || (o.fixed && o.kind !== 'living') || o.kind === 'water') continue;
    const solid = o.mass >= M.blockingMass || o.kind === 'tree' || o.kind === 'living' || o.kind === 'log';
    if (!solid) continue;
    const reach = o.kind === 'log' && o.fallLength === undefined ? (o.radius ?? 0.3) * 0.35 : (o.radius ?? 0.3);
    if (distance(p, o.position) < reach + r) return `the ${o.name ?? o.id}`;
  }
  for (const c of state.casters) {
    if (c.id === moverId || c.knockedOut) continue;
    if (distance(p, c.position) < 2 * r) return c.name;
  }
  return null;
}

/** Whether `caster` can walk from where it stands to `to` this turn. */
export function canWalk(state: Encounter, caster: Caster, to: Vec2): WalkCheck {
  const start = state.turnStart?.casterId === caster.id ? state.turnStart.position : caster.position;
  if (distance(start, to) > moveReach(caster) + 1e-9) return { ok: false, reason: 'too far this turn' };
  const from = caster.position;
  const len = distance(from, to);
  const steps = Math.max(1, Math.ceil(len / M.pathStep));
  for (let k = 1; k <= steps; k++) {
    const p = { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps };
    const why = blockedAt(state, p, caster.id);
    if (why) return { ok: false, reason: `blocked by ${why}` };
  }
  // A frozen puddle is a slide hazard you can't stop on; a frozen river strip is a crossing.
  const ice = state.objects.find((o) => isFrozen(o) && !o.wornBy && !o.river && distance(o.position, to) <= (o.radius ?? 0));
  if (ice) return { ok: false, reason: "can't stop on ice" };
  return { ok: true };
}

/** Walkable spots within reach: rings around the turn start (plus where the mage stands). */
export function reachableSamples(state: Encounter, caster: Caster, n: number = M.samples): Vec2[] {
  const start = state.turnStart?.casterId === caster.id ? state.turnStart.position : caster.position;
  const reach = moveReach(caster);
  const out: Vec2[] = [{ ...caster.position }];
  const rings = [0.5, 1];
  const perRing = Math.max(1, Math.round(n / rings.length));
  for (const k of rings) {
    for (let i = 0; i < perRing; i++) {
      const a = (i / perRing) * Math.PI * 2 + k; // offset rings so spots don't line up
      const p = { x: start.x + Math.cos(a) * reach * k, y: start.y + Math.sin(a) * reach * k };
      if (canWalk(state, caster, p).ok) out.push(p);
    }
  }
  return out;
}
