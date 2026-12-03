/**
 * The world reacting (spec 9.1): wind, clouds that block sight, fire that spreads,
 * hot plates, the river in strips. Pure rules; the renderer only draws the result.
 */
import { TUNING } from '../data/tuning';
import { MATERIALS } from '../data/materials';
import type { Caster, Cloud, Encounter, Vec2, WorldObject } from './types';
import { arcAlongPolyline, distanceToPolyline, distanceToSegment, unit, type P2 } from './geometry';
import { distance } from './physics';
import { next } from './rng';
import { log, newId } from './log';
import { isFrozen, isHeldStill, objectName, onBridge, onStrip, recordEvent, riverPlunge } from './hazards';

const W = TUNING.world;

// ── Sight ─────────────────────────────────────────────────────────────────

/** Whether a straight line from `a` to `b` passes through no cloud. Nobody aims at what they cannot see. */
export function clearLine(state: Encounter, a: P2, b: P2): boolean {
  return !state.clouds.some((c) => c.kind !== 'mist' && distanceToSegment(c.position, a, b) < c.radius);
}

export function canSee(state: Encounter, observer: Caster, target: Caster): boolean {
  return clearLine(state, observer.position, target.position);
}

/** The cloud (if any) hiding this point. */
export function cloudAt(state: Encounter, p: P2): Cloud | null {
  return state.clouds.find((c) => distance(c.position, p) < c.radius) ?? null;
}

// ── Dead ground (spec 8.2 hazard arenas) ─────────────────────────────────

/** The dead-ground zone at this point, if any. */
export function deadGroundAt(state: Encounter, p: P2): NonNullable<NonNullable<Encounter['arena']>['deadGround']>[number] | null {
  return state.arena?.deadGround?.find((z) => distance(z.position, p) <= z.radius) ?? null;
}

/**
 * Why a spell with these runes fails here (null if it does not): a rune dead in a zone fails when the
 * caster stands in that zone, or when anything the spell touches or aims at lies in it.
 */
export function deadGroundProblem(state: Encounter, casterAt: P2, runes: readonly string[], points: readonly P2[]): string | null {
  for (const z of state.arena?.deadGround ?? []) {
    const rune = runes.find((r) => z.runes.includes(r));
    if (!rune) continue;
    if (distance(z.position, casterAt) <= z.radius) return `"${rune}" will not take hold where you stand: ${z.why}`;
    if (points.some((p) => distance(z.position, p) <= z.radius)) return `"${rune}" will not take hold there: ${z.why}`;
  }
  return null;
}

// ── Wind and clouds ───────────────────────────────────────────────────────

export function setWind(state: Encounter, dir: Vec2): void {
  state.wind = { dir: unit(dir.x, dir.y), rounds: W.windRounds };
}

export function addCloud(state: Encounter, kind: Cloud['kind'], position: Vec2, radius: number, rounds: number): Cloud {
  const cloud: Cloud = { id: newId(state, kind), kind, position: { ...position }, radius, rounds };
  state.clouds.push(cloud);
  recordEvent(state, { type: 'cloud', id: cloud.id, kind });
  return cloud;
}

/** Steam off boiled water: the plume grows with the mass boiled. */
export function steamFrom(state: Encounter, position: Vec2, kg: number): Cloud {
  return addCloud(state, 'steam', position, W.steamRadius + W.steamPerKg * Math.sqrt(Math.max(0, kg)), W.steamRounds);
}

/** A gust at a point: shoves clouds along the wind, clearing the air there. */
export function gustClouds(state: Encounter, at: Vec2, dir: Vec2): string[] {
  const moved: string[] = [];
  for (const c of state.clouds) {
    if (distance(c.position, at) > W.gustRadius + c.radius) continue;
    c.position = { x: c.position.x + dir.x * W.gustCarry, y: c.position.y + dir.y * W.gustCarry };
    c.radius = Math.max(0, c.radius - W.cloudThin);
    moved.push(c.id);
  }
  state.clouds = state.clouds.filter((c) => c.radius > 0.2);
  return moved;
}

/** A warm draught at a point: fog and steam there thin away. */
export function warmClouds(state: Encounter, at: Vec2, radius: number): string[] {
  const gone: string[] = [];
  for (const c of state.clouds) {
    if (c.kind === 'smoke' || distance(c.position, at) > radius + c.radius) continue;
    c.radius = Math.max(0, c.radius - radius);
    gone.push(c.id);
  }
  state.clouds = state.clouds.filter((c) => c.radius > 0.2);
  return gone;
}

/** End of round: clouds drift downwind and thin; the wind drops; hot plates cool. */
export function driftClouds(state: Encounter): void {
  const wind = state.wind;
  for (const c of state.clouds) {
    if (c.standing) continue;
    if (wind) c.position = { x: c.position.x + wind.dir.x * W.windDrift, y: c.position.y + wind.dir.y * W.windDrift };
    c.rounds -= 1;
    c.radius -= W.cloudThin;
  }
  const half = { x: state.tile.width / 2, y: state.tile.depth / 2 };
  state.clouds = state.clouds.filter((c) => c.rounds > 0 && c.radius > 0.2 && Math.abs(c.position.x) < half.x + c.radius && Math.abs(c.position.y) < half.y + c.radius);
  if (wind && !wind.steady) {
    wind.rounds -= 1;
    if (wind.rounds <= 0) {
      state.wind = null;
      const gale = state.arena?.gale;
      if (gale) {
        // A spell can only turn a gale for a while (spec 8.2): it comes back.
        state.wind = { dir: unit(gale.dir.x, gale.dir.y), rounds: 1, steady: true };
        log(state, null, 'The gale comes back.');
      } else log(state, null, 'The wind drops.');
    }
  }
  for (const o of state.objects) {
    if (o.hotRounds) {
      o.hotRounds -= 1;
      if (o.hotRounds <= 0) {
        o.hotRounds = undefined;
        log(state, null, `The ${objectName(o)} has cooled.`);
      }
    }
  }
}

// ── Fire ──────────────────────────────────────────────────────────────────

export function flammable(o: WorldObject): boolean {
  return !o.destroyed && !o.wornBy && MATERIALS[o.material]?.ignitionPoint !== undefined;
}

export function burnRoundsFor(o: WorldObject): number {
  return MATERIALS[o.material]?.burnRounds ?? W.fireRounds;
}

/** Set a thing alight (if it can burn and is not already burning). */
export function ignite(state: Encounter, o: WorldObject, by: string | undefined): boolean {
  if (!flammable(o) || o.burning) return false;
  o.burning = burnRoundsFor(o);
  o.ignitedBy = by;
  const m = MATERIALS[o.material]!;
  if (o.temperature < m.ignitionPoint!) o.temperature = m.ignitionPoint!;
  recordEvent(state, { type: 'ignite', id: o.id });
  return true;
}

export function extinguish(state: Encounter, o: WorldObject): boolean {
  if (!o.burning) return false;
  o.burning = 0;
  const m = MATERIALS[o.material];
  if (m?.ignitionPoint !== undefined && o.temperature >= m.ignitionPoint) o.temperature = m.ignitionPoint - 1;
  recordEvent(state, { type: 'douse', id: o.id });
  return true;
}

/** A lifted strip of water (or any lifted water): a wall fire cannot jump and thrown things cannot pass. */
export function isWaterWall(o: WorldObject): boolean {
  return o.kind === 'water' && !o.destroyed && !o.wornBy && o.height > 0 && o.heldBy !== null && o.temperature >= 0;
}

/** Whether a straight line from `a` to `b` crosses open water or a wall of water (fire never jumps either). */
export function crossesWater(state: Encounter, a: P2, b: P2): boolean {
  const r = state.river;
  if (r) {
    // Sample along the line: any point in the water (and not on the bridge) blocks.
    const n = Math.max(2, Math.ceil(distance(a, b) / 0.25));
    for (let k = 1; k < n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      if (distanceToPolyline(p, r.points) <= r.halfWidth && !onBridge(state, p) && !onFrozenStrip(state, p)) return true;
    }
  }
  return state.objects.some((o) => isWaterWall(o) && distanceToSegment(o.position, a, b) <= (o.radius ?? 0.5));
}

/** Gap between two footprints. */
function gap(a: WorldObject, b: WorldObject): number {
  return Math.max(0, distance(a.position, b.position) - (a.radius ?? 0.5) - (b.radius ?? 0.5));
}

/** Where the fire could jump from `fire` within `reach`: things that burn, not burning, not across water. */
export function fireNeighbours(state: Encounter, fire: WorldObject, reach: number): WorldObject[] {
  return state.objects.filter((o) => o.id !== fire.id && flammable(o) && !o.burning && gap(fire, o) <= reach && !crossesWater(state, fire.position, o.position));
}

/**
 * End of round: each fire makes a hidden roll to jump to each thing that can burn within
 * reach, more likely downwind, never across water or a wall of water.
 */
export function spreadFires(state: Encounter): void {
  const burning = state.objects.filter((o) => o.burning && !o.destroyed);
  for (const fire of burning) {
    for (const o of fireNeighbours(state, fire, W.fireSpreadReach)) {
      if (o.burning) continue; // caught from another fire this round
      let chance = W.fireSpreadChance;
      if (state.wind) {
        const d = unit(o.position.x - fire.position.x, o.position.y - fire.position.y);
        chance *= 1 + W.fireDownwind * (d.x * state.wind.dir.x + d.y * state.wind.dir.y);
      }
      const [r, rng] = next(state.rng);
      state.rng = rng;
      if (r < chance && ignite(state, o, fire.ignitedBy)) {
        log(state, null, `The fire spreads from the ${objectName(fire)} to the ${objectName(o)}.`);
      }
    }
  }
}

/** "push fire": the flames leap to the next thing that can burn in the aimed direction. */
export function steerFire(state: Encounter, fire: WorldObject, toward: Vec2): WorldObject | null {
  const dir = unit(toward.x - fire.position.x, toward.y - fire.position.y);
  let best: { o: WorldObject; score: number } | null = null;
  for (const o of fireNeighbours(state, fire, W.fireSteerReach)) {
    const d = unit(o.position.x - fire.position.x, o.position.y - fire.position.y);
    const along = d.x * dir.x + d.y * dir.y;
    if (along < 0.3) continue;
    const score = along - gap(fire, o) / W.fireSteerReach;
    if (!best || score > best.score) best = { o, score };
  }
  if (!best) return null;
  ignite(state, best.o, fire.ignitedBy);
  return best.o;
}

/** Fires fill the air with smoke each round. */
export function smokeFromFires(state: Encounter): void {
  for (const o of state.objects) {
    if (!o.burning || o.destroyed) continue;
    addCloud(state, 'smoke', o.position, W.smokeRadius + (o.radius ?? 0.5) * 0.4, W.smokeRounds);
  }
}

// ── Hot plates ────────────────────────────────────────────────────────────

export function isHotPlate(o: WorldObject): boolean {
  return (o.hotRounds ?? 0) > 0 && !o.destroyed;
}

/** Heated stone past the hot-plate line stays hot for rounds; nobody walks onto it. */
export function updateHotPlate(state: Encounter, o: WorldObject, from: number): boolean {
  if (o.kind !== 'stone') return false;
  if (o.temperature >= W.hotPlateTemp && from < W.hotPlateTemp) {
    o.hotRounds = W.hotPlateRounds;
    log(state, null, `The ${objectName(o)} glows with heat: nobody will step on it.`);
    return true;
  }
  if (o.temperature < W.hotPlateTemp && o.hotRounds) {
    o.hotRounds = undefined;
    log(state, null, `The ${objectName(o)} is cool enough to touch again.`);
  }
  return false;
}

// ── The river in strips ───────────────────────────────────────────────────

export function frozenStripAt(state: Encounter, p: P2): WorldObject | null {
  return state.objects.find((o) => o.river && isFrozen(o) && o.height === 0 && onStrip(state, o, p)) ?? null;
}

/** On a frozen strip of river: a crossing, and a risk. */
export function onFrozenStrip(state: Encounter, p: P2): boolean {
  return frozenStripAt(state, p) !== null;
}

/** Mages standing on this strip (used when it thaws under them). */
export function standingOn(state: Encounter, o: WorldObject): Caster[] {
  return state.casters.filter((c) => !c.knockedOut && onStrip(state, o, c.position));
}

// ── Holding the river ─────────────────────────────────────────────────────

/** Where a strip sits along the river's flow (larger is further downstream). */
export function downstreamOrder(state: Encounter, o: WorldObject): number {
  return state.river ? arcAlongPolyline(o.position, state.river.points) : 0;
}

/**
 * A held river let go (spec 3.4, 9.1): the water surges downstream from the strips that were
 * held. Ice downstream shatters, whoever stands on it or in the water is swept away, and
 * villagers caught on the ice are hurt. Lifted walls are not touched.
 */
export function surge(state: Encounter, by: Caster | null, held: WorldObject[]): void {
  const released = held.filter(isHeldStill);
  if (released.length === 0) return;
  for (const o of released) o.heldBy = null;
  const from = Math.min(...released.map((o) => downstreamOrder(state, o)));
  const swept = state.objects
    .filter((o) => o.river && !o.destroyed && o.height === 0 && downstreamOrder(state, o) >= from - 1e-6)
    .sort((a, b) => downstreamOrder(state, a) - downstreamOrder(state, b));
  recordEvent(state, { type: 'surge', ids: swept.map((o) => o.id) });
  log(state, by?.id ?? null, released.length > 1 ? `The river surges free over ${released.length} strips!` : 'The river surges free!');
  const flow = state.river ? unit(state.river.points.at(-1)!.x - state.river.points[0]!.x, state.river.points.at(-1)!.y - state.river.points[0]!.y) : { x: 1, y: 0 };
  for (const o of swept) {
    const wasIce = isFrozen(o);
    if (wasIce) {
      o.temperature = TUNING.world.riverTemperature;
      log(state, by?.id ?? null, `The surge smashes the ice on the ${objectName(o)}.`);
    }
    for (const c of state.casters) {
      if (c.knockedOut || !onStrip(state, o, c.position)) continue;
      log(state, c.id, wasIce ? `The ice goes out from under ${c.name}!` : `${c.name} is caught in the open water.`);
      riverPlunge(state, c, flow, by?.side ?? null, true);
    }
    for (const v of state.villagers) {
      if ((v.state === 'crossing' || v.state === 'waiting') && onStrip(state, o, v.position)) {
        v.state = 'hurt';
        log(state, null, `${v.name} is swept off the ice!`);
      }
    }
  }
}
