import { TUNING } from '../data/tuning';
import type { CastEvent, Caster, Encounter, Side, Vec2, WorldObject } from './types';
import { distanceToPolyline, distanceToSegment, inRect, unit, type P2 } from './geometry';
import { spend } from './energy';
import { resolveHit, wardRule } from './wards';
import { next } from './rng';
import { vael, log } from './log';

const W = TUNING.world;

// ── Events (what a cast did, for previews and animation) ─────────────────

export type { CastEvent };

const EVENTS = new WeakMap<Encounter, CastEvent[]>();

export function beginEvents(state: Encounter): void {
  EVENTS.set(state, []);
}

export function hasEvents(state: Encounter): boolean {
  return EVENTS.has(state);
}

export function peekEvents(state: Encounter): CastEvent[] {
  return [...(EVENTS.get(state) ?? [])];
}

/** Credit a side with harm it dealt (never for harming itself). */
export function addHarm(state: Encounter, by: Side | null | undefined, victim: Caster, amount: number): void {
  if (!by || by === victim.side || amount <= 0) return;
  state.harm[by] += amount;
}

export function takeEvents(state: Encounter): CastEvent[] {
  const e = EVENTS.get(state) ?? [];
  EVENTS.delete(state);
  return e;
}

export function recordEvent(state: Encounter, e: CastEvent): void {
  EVENTS.get(state)?.push(e);
}

// ── Where things stand ────────────────────────────────────────────────────

export function objectName(o: WorldObject): string {
  return o.name ?? o.id;
}

export function isFrozen(o: WorldObject): boolean {
  return o.kind === 'water' && !o.destroyed && o.temperature < 0;
}

/** On a frozen puddle (or any frozen water with a footprint). */
export function standingOnIce(state: Encounter, p: P2): boolean {
  return state.objects.some((o) => isFrozen(o) && !o.wornBy && Math.hypot(o.position.x - p.x, o.position.y - p.y) <= (o.radius ?? 0));
}

export function bridgeIntact(state: Encounter): boolean {
  const b = state.river?.bridge;
  if (!b) return false;
  const o = state.objects.find((x) => x.id === b.id);
  return !!o && !o.destroyed;
}

export function onBridge(state: Encounter, p: P2): boolean {
  const b = state.river?.bridge;
  return !!b && bridgeIntact(state) && inRect(p, b.center, b.halfLength, b.halfWidth);
}

/** In the water: inside the river and not held up by an intact bridge or a frozen strip. */
export function inRiver(state: Encounter, p: P2): boolean {
  const r = state.river;
  if (!r) return false;
  if (distanceToPolyline(p, r.points) > r.halfWidth || onBridge(state, p)) return false;
  return !state.objects.some((o) => o.river && isFrozen(o) && o.height === 0 && onStrip(state, o, p));
}

/** The river's direction at the point of its centre line nearest `p`. */
export function riverTangent(river: NonNullable<Encounter['river']>, p: P2): Vec2 {
  let best = Infinity;
  let dir: Vec2 = { x: 0, y: 1 };
  for (let k = 0; k + 1 < river.points.length; k++) {
    const a = river.points[k]!;
    const b = river.points[k + 1]!;
    const d = distanceToSegment(p, a, b);
    if (d < best) {
      best = d;
      dir = unit(b.x - a.x, b.y - a.y);
    }
  }
  return dir;
}

/**
 * Whether `p` lies on this strip's band of river: within half a strip spacing of the
 * strip's centre along the river, and within the river's width (the bridge is not river).
 */
export function onStrip(state: Encounter, o: WorldObject, p: P2): boolean {
  const r = state.river;
  if (!r || !o.river) return false;
  if (distanceToPolyline(p, r.points) > r.halfWidth || onBridge(state, p)) return false;
  const t = riverTangent(r, o.position);
  const along = (p.x - o.position.x) * t.x + (p.y - o.position.y) * t.y;
  return Math.abs(along) <= TUNING.world.riverStripSpacing / 2;
}

/** A river strip someone is holding still (not frozen, not lifted). */
export function isHeldStill(o: WorldObject): boolean {
  return !!o.river && !o.destroyed && o.heldBy !== null && o.height === 0 && o.temperature >= 0;
}

/** The held strip under `p`, if any: still water, no current. */
export function heldStripAt(state: Encounter, p: P2): WorldObject | null {
  return state.objects.find((o) => isHeldStill(o) && onStrip(state, o, p)) ?? null;
}

/** Keep worn items on their wearer. */
export function syncWorn(state: Encounter): void {
  for (const o of state.objects) {
    if (!o.wornBy) continue;
    const c = state.casters.find((x) => x.id === o.wornBy);
    if (c) o.position = { ...c.position };
  }
}

// ── The river ─────────────────────────────────────────────────────────────

/** Walk from `from` along `dir` until out of the water; returns the first dry point. */
function exitAlong(state: Encounter, from: P2, dir: P2): P2 {
  const step = 0.05;
  const limit = state.tile.width + state.tile.depth;
  let p = { ...from };
  for (let d = 0; d < limit && inRiver(state, p); d += step) p = { x: p.x + dir.x * step, y: p.y + dir.y * step };
  return p;
}

/**
 * A mage shoved into the river. Hidden roll: the current may catch them
 * (energy lost, carried on to the far bank), or they scramble out the nearer side.
 * Either way they are Soaked for their next turn.
 */
export function riverPlunge(state: Encounter, victim: Caster, dir: P2, by: Side | null = null, surge = false): void {
  const entry = { ...victim.position };
  recordEvent(state, { type: 'plunge', id: victim.id, entry });
  const still = !surge && heldStripAt(state, victim.position) !== null;
  const [roll, rng] = next(state.rng);
  state.rng = rng;
  const ahead = exitAlong(state, victim.position, dir);
  if (surge) {
    // The surge always catches: it carries its victim downstream and out on the far side.
    const t = state.river ? riverTangent(state.river, victim.position) : dir;
    const swept = { x: victim.position.x + t.x * W.riverSurgeCarry, y: victim.position.y + t.y * W.riverSurgeCarry };
    const out = exitAlong(state, swept, dir);
    const lost = Math.min(victim.energy, W.riverSurgeDamage);
    spend(victim, W.riverSurgeDamage);
    addHarm(state, by, victim, lost);
    recordEvent(state, { type: 'hit', id: victim.id, energy: lost, ward: 0, broke: false });
    victim.position = { x: out.x + dir.x * W.riverCarryMargin, y: out.y + dir.y * W.riverCarryMargin };
    log(state, victim.id, `The surge sweeps ${victim.name} downstream: ${vael(W.riverSurgeDamage)} lost.`);
  } else if (!still && roll < W.riverCurrentChance) {
    const lost = Math.min(victim.energy, W.riverDamage);
    spend(victim, W.riverDamage);
    addHarm(state, by, victim, lost);
    recordEvent(state, { type: 'hit', id: victim.id, energy: lost, ward: 0, broke: false });
    victim.position = { x: ahead.x + dir.x * W.riverCarryMargin, y: ahead.y + dir.y * W.riverCarryMargin };
    log(state, victim.id, `The current catches ${victim.name}: ${vael(W.riverDamage)} lost, dragged to the far bank.`);
  } else {
    const back = { x: -dir.x, y: -dir.y };
    const behind = exitAlong(state, victim.position, back);
    const dAhead = Math.hypot(ahead.x - victim.position.x, ahead.y - victim.position.y);
    const dBehind = Math.hypot(behind.x - victim.position.x, behind.y - victim.position.y);
    const [exit, d] = dAhead <= dBehind ? [ahead, dir] : [behind, back];
    victim.position = { x: exit.x + d.x * W.riverScrambleMargin, y: exit.y + d.y * W.riverScrambleMargin };
    log(state, victim.id, still ? `${victim.name} wades out of the held water.` : `${victim.name} splashes into the river and scrambles out.`);
  }
  victim.soakedTurns = W.soakedTurns;
  syncWorn(state);
}

// ── Fire ──────────────────────────────────────────────────────────────────

/** Start of a caster's turn: standing by a fire hurts, and wards don't help. A Soaked mage puts out a fire they stand in. */
export function startOfTurnHazards(state: Encounter, c: Caster): void {
  for (const o of state.objects) {
    if (!o.burning || o.destroyed) continue;
    const d = Math.hypot(o.position.x - c.position.x, o.position.y - c.position.y);
    const onTop = (state.river?.bridge?.id === o.id && onBridge(state, c.position)) || d <= (o.radius ?? 0.5);
    if (onTop && c.soakedTurns > 0) {
      o.burning = 0;
      recordEvent(state, { type: 'douse', id: o.id });
      log(state, c.id, `${c.name}, dripping wet, smothers the fire on the ${objectName(o)}.`);
      continue;
    }
    const near = d <= (o.radius ?? 0.5) + W.fireReach;
    if (near || onTop) {
      // Fire beside or underfoot is a ground hit: ordinary heat wards let it through (their hole), a hearth ward does not.
      const before = c.energy;
      const out = resolveHit(c, ['heat', 'ground'], W.fireDamage);
      for (const t of out.held) recordEvent(state, { type: 'ward', id: c.id, wardType: t, rule: wardRule(t), held: true });
      spend(c, out.through);
      const lost = before - c.energy;
      const igniter = state.casters.find((x) => x.id === o.ignitedBy);
      addHarm(state, igniter?.side, c, lost + out.absorbedByPool);
      recordEvent(state, { type: 'hit', id: c.id, energy: lost, ward: out.absorbedByPool, broke: out.broken.length > 0 });
      if (out.through <= 0) log(state, c.id, `The burning ${objectName(o)} licks at ${c.name}: "${wardRule(out.held[0]!).replace(/\.$/, '')}" holds.`);
      else log(state, c.id, `${c.name} is scorched by the burning ${objectName(o)} (${vael(out.through)}).`);
    }
  }
}

/** End of a round: fires burn down; burned-out things are gone (ash). Burning houses leave their walls. */
export function endOfRoundBurn(state: Encounter): void {
  for (const o of state.objects) {
    if (!o.burning || o.destroyed) continue;
    o.burning -= 1;
    if (o.burning <= 0) {
      o.burning = 0;
      o.destroyed = true;
      log(state, null, `The ${objectName(o)} burns away.`);
    }
  }
}
