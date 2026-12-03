import { TUNING } from '../data/tuning';
import type { CastEvent, Caster, Encounter, Side, Vec2, WorldObject } from './types';
import { distanceToPolyline, inRect, type P2 } from './geometry';
import { spend } from './energy';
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

/** On a frozen strip of river (ice that carries a walker). */
export function onRiverIce(state: Encounter, p: P2): boolean {
  const r = state.river;
  if (!r || distanceToPolyline(p, r.points) > r.halfWidth + TUNING.village.iceBankOverlap) return false;
  // A frozen strip is a band across the river, bank to bank.
  const half = TUNING.village.riverStripLength / 2;
  return state.objects.some((o) => o.river && isFrozen(o) && o.height === 0 && Math.abs(o.position.y - p.y) <= half);
}

/** In the water: inside the river and not held up by an intact bridge or river ice. */
export function inRiver(state: Encounter, p: P2): boolean {
  const r = state.river;
  if (!r) return false;
  return distanceToPolyline(p, r.points) <= r.halfWidth && !onBridge(state, p) && !onRiverIce(state, p);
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
export function riverPlunge(state: Encounter, victim: Caster, dir: P2, by: Side | null = null): void {
  const entry = { ...victim.position };
  recordEvent(state, { type: 'plunge', id: victim.id, entry });
  const [roll, rng] = next(state.rng);
  state.rng = rng;
  const ahead = exitAlong(state, victim.position, dir);
  if (roll < W.riverCurrentChance) {
    const damage = state.rules.riverDamage;
    const lost = Math.min(victim.energy, damage);
    spend(victim, damage);
    addHarm(state, by, victim, lost);
    recordEvent(state, { type: 'hit', id: victim.id, energy: lost, ward: 0, broke: false });
    victim.position = { x: ahead.x + dir.x * W.riverCarryMargin, y: ahead.y + dir.y * W.riverCarryMargin };
    log(state, victim.id, `The current catches ${victim.name}: ${vael(damage)} lost, dragged to the far bank.`);
  } else {
    const back = { x: -dir.x, y: -dir.y };
    const behind = exitAlong(state, victim.position, back);
    const dAhead = Math.hypot(ahead.x - victim.position.x, ahead.y - victim.position.y);
    const dBehind = Math.hypot(behind.x - victim.position.x, behind.y - victim.position.y);
    const [exit, d] = dAhead <= dBehind ? [ahead, dir] : [behind, back];
    victim.position = { x: exit.x + d.x * W.riverScrambleMargin, y: exit.y + d.y * W.riverScrambleMargin };
    log(state, victim.id, `${victim.name} splashes into the river and scrambles out.`);
  }
  victim.soakedTurns = W.soakedTurns;
  syncWorn(state);
}

// ── Fire ──────────────────────────────────────────────────────────────────

/** Start of a caster's turn: standing by a fire hurts, and wards don't help. */
export function startOfTurnHazards(state: Encounter, c: Caster): void {
  for (const o of state.objects) {
    if (!o.burning || o.destroyed) continue;
    const near = Math.hypot(o.position.x - c.position.x, o.position.y - c.position.y) <= (o.radius ?? 0.5) + W.fireReach;
    const onTop = state.river?.bridge?.id === o.id && onBridge(state, c.position);
    if (near || onTop) {
      const damage = state.rules.fireDamage;
      const lost = Math.min(c.energy, damage);
      spend(c, damage);
      const igniter = state.casters.find((x) => x.id === o.ignitedBy);
      addHarm(state, igniter?.side, c, lost);
      recordEvent(state, { type: 'hit', id: c.id, energy: lost, ward: 0, broke: false });
      log(state, c.id, `${c.name} is scorched by the burning ${objectName(o)} (${vael(damage)}).`);
    }
  }
  // Hot plates: hot stone or metal on the ground scalds whoever stands by it.
  for (const o of state.objects) {
    if (o.burning || o.destroyed || o.wornBy || o.heldBy || !isHotPlate(o)) continue;
    if (Math.hypot(o.position.x - c.position.x, o.position.y - c.position.y) > (o.radius ?? 0.5) + TUNING.reactions.scaldReach) continue;
    const damage = state.rules.scaldDamage;
    const lost = Math.min(c.energy, damage);
    spend(c, damage);
    recordEvent(state, { type: 'hit', id: c.id, energy: lost, ward: 0, broke: false });
    log(state, c.id, `${c.name} is scalded by the hot ${objectName(o)} (${vael(damage)}).`);
  }
}

/** Hot stone or metal lying on the ground: nobody wants to stand by it. */
export function isHotPlate(o: WorldObject): boolean {
  return (o.material === 'stone' || o.material === 'iron' || o.material === 'silver') && o.temperature >= TUNING.reactions.scaldTemp;
}

/** End of a round: fires burn down; burned-out things are gone. */
export function endOfRoundBurn(state: Encounter): void {
  let grass = 0;
  for (const o of state.objects) {
    if (!o.burning || o.destroyed) continue;
    o.burning -= 1;
    if (o.burning <= 0) {
      o.burning = 0;
      o.destroyed = true;
      if (o.kind === 'grass') grass++;
      else log(state, null, `The ${objectName(o)} burns away.`);
    }
  }
  if (grass > 0) log(state, null, `${grass} patch${grass > 1 ? 'es' : ''} of grass burn${grass > 1 ? '' : 's'} out.`);
}
