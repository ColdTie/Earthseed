/**
 * Fire that spreads by itself. Dry grass and wood catch from a small hot spot,
 * burn for a few rounds, and light their neighbours at the end of every round
 * (a hidden roll, leaning with the wind). Held water stops it; so does cooling.
 */
import { TUNING } from '../data/tuning';
import { MATERIALS } from '../data/materials';
import type { Encounter, Vec2, WorldObject } from './types';
import { distanceToSegment, unit } from './geometry';
import { isFrozen, objectName, recordEvent } from './hazards';
import { log } from './log';
import { next } from './rng';

const R = TUNING.reactions;

export function ignitionPoint(o: WorldObject): number | undefined {
  return MATERIALS[o.material]?.ignitionPoint;
}

/** Can catch fire right now. */
export function isFlammable(o: WorldObject): boolean {
  return ignitionPoint(o) !== undefined && !o.destroyed && !o.wornBy && !o.burning && !isFrozen(o);
}

export function isBurning(o: WorldObject): boolean {
  return !!o.burning && !o.destroyed;
}

/** Mass of a burning thing that a heat or cool spell must change (the flames, not the whole log). */
export function fireMass(o: WorldObject): number {
  return Math.min(o.mass, R.fireMass[o.material] ?? o.mass);
}

/** Set something alight. Nothing catches under a wall of held water. Returns whether it caught. */
export function ignite(state: Encounter, o: WorldObject, by: string | null): boolean {
  const point = ignitionPoint(o);
  if (point === undefined || o.destroyed || o.burning) return false;
  if (underWaterWall(state, o.position)) return false;
  o.burning = R.burnRounds[o.material] ?? TUNING.world.fireRounds;
  o.temperature = Math.max(o.temperature, point + R.burningHeat);
  if (by) o.ignitedBy = by;
  else delete o.ignitedBy;
  recordEvent(state, { type: 'ignite', id: o.id });
  return true;
}

/** Put a fire out. Grass that has burned is spent and can't catch again; wood can. */
export function extinguish(state: Encounter, o: WorldObject): void {
  if (!o.burning) return;
  o.burning = 0;
  const point = ignitionPoint(o) ?? 0;
  o.temperature = Math.min(o.temperature, point - R.burningHeat);
  if (o.kind === 'grass') o.destroyed = true;
  recordEvent(state, { type: 'extinguish', id: o.id });
}

/** Water held up in the air (a wall of water) stops fire spreading near it. */
export function underWaterWall(state: Encounter, p: Vec2): boolean {
  return state.objects.some((w) => w.kind === 'water' && w.heldBy && w.height > 0 && Math.hypot(w.position.x - p.x, w.position.y - p.y) <= R.waterWallRadius);
}

/** How close two things must be for fire to jump between them. */
function reach(a: WorldObject, b: WorldObject): number {
  return (a.radius ?? 0.5) + (b.radius ?? 0.5) + R.spreadGap;
}

/** End of a round: every fire may light each neighbour (hidden roll, wind-leaning). */
export function spreadFire(state: Encounter): string[] {
  const burning = state.objects.filter(isBurning);
  const lit = new Set<string>();
  const wind = Math.hypot(state.wind.x, state.wind.y) > 0 ? unit(state.wind.x, state.wind.y) : null;
  for (const src of burning) {
    for (const n of state.objects) {
      if (n.id === src.id || lit.has(n.id) || !isFlammable(n)) continue;
      const d = Math.hypot(n.position.x - src.position.x, n.position.y - src.position.y);
      if (d > reach(src, n)) continue;
      if (underWaterWall(state, n.position)) continue;
      let chance = R.spreadChance;
      if (wind && d > 0) {
        const along = ((n.position.x - src.position.x) * wind.x + (n.position.y - src.position.y) * wind.y) / d;
        if (along > 0.5) chance += R.windBonus;
        else if (along < -0.5) chance -= R.windPenalty;
      }
      const [roll, rng] = next(state.rng);
      state.rng = rng;
      if (roll < chance) lit.add(n.id);
    }
  }
  for (const id of lit) {
    const o = state.objects.find((x) => x.id === id)!;
    const src = burning.find((b) => Math.hypot(b.position.x - o.position.x, b.position.y - o.position.y) <= reach(b, o));
    ignite(state, o, src?.ignitedBy ?? null);
  }
  const named = [...lit].map((id) => state.objects.find((x) => x.id === id)!).filter((o) => o.kind !== 'grass');
  if (lit.size > 0) {
    const grass = lit.size - named.length;
    const parts = [...named.map((o) => `the ${objectName(o)}`), ...(grass > 0 ? [`${grass} patch${grass > 1 ? 'es' : ''} of grass`] : [])];
    log(state, null, `The fire spreads to ${parts.join(', ')}.`);
  }
  return [...lit];
}

/**
 * Flames carried by wind: every fire within the gust's lane lights flammable things
 * up to `length` further along `dir` (and within the lane). Returns what caught.
 */
export function fanFlames(state: Encounter, from: Vec2, dir: Vec2, length: number, halfWidth: number, by: string): string[] {
  const end = { x: from.x + dir.x * length, y: from.y + dir.y * length };
  const fires = state.objects.filter((o) => isBurning(o) && distanceToSegment(o.position, from, end) <= halfWidth + (o.radius ?? 0.5));
  const lit: string[] = [];
  for (const f of fires) {
    const tip = { x: f.position.x + dir.x * R.gustFireReach, y: f.position.y + dir.y * R.gustFireReach };
    for (const n of state.objects) {
      if (!isFlammable(n) || lit.includes(n.id)) continue;
      if (underWaterWall(state, n.position)) continue;
      const ahead = (n.position.x - f.position.x) * dir.x + (n.position.y - f.position.y) * dir.y;
      if (ahead <= 0) continue;
      if (distanceToSegment(n.position, f.position, tip) <= halfWidth + (n.radius ?? 0.5)) lit.push(n.id);
    }
  }
  for (const id of lit) ignite(state, state.objects.find((x) => x.id === id)!, by);
  return lit;
}

/** A fire flares: it lights every neighbour at once, no roll. */
export function flare(state: Encounter, src: WorldObject, by: string): string[] {
  const lit: string[] = [];
  for (const n of state.objects) {
    if (n.id === src.id || !isFlammable(n)) continue;
    if (Math.hypot(n.position.x - src.position.x, n.position.y - src.position.y) > reach(src, n)) continue;
    if (underWaterWall(state, n.position)) continue;
    lit.push(n.id);
  }
  for (const id of lit) ignite(state, state.objects.find((x) => x.id === id)!, by);
  return lit;
}

/** Douse every fire within `radius` of `p` (falling water, smothered air). */
export function douse(state: Encounter, p: Vec2, radius: number): string[] {
  const out: string[] = [];
  for (const o of state.objects) {
    if (!isBurning(o)) continue;
    if (Math.hypot(o.position.x - p.x, o.position.y - p.y) > radius + (o.radius ?? 0.5)) continue;
    extinguish(state, o);
    out.push(o.id);
  }
  return out;
}
