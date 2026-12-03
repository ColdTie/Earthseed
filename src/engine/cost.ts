import { TUNING } from '../data/tuning';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, VerbRune } from './types';
import type { ParsedSpell } from './parser';
import { type Bound, areaScale, boundId, boundPosition, isFireRune } from './binding';
import { fireMass } from './fire';
import { airPushCost, distance, distanceMultiplier, kineticCost, liftCost, thermalCost } from './physics';
import { wasteMultiplier } from './passives';

const BODY_TEMPERATURE = 37;

export interface CostLine {
  verb: string;
  targetId: string | null;
  physics: number; // J the effect itself needs
  distanceMult: number;
  waste: number;
  total: number;
}

export interface SpellPrice {
  lines: CostLine[];
  physics: number;
  total: number;
  /** Before the body curve, fatigue and strain (physics × distance × waste). */
  raw: number;
  /** Cost multiplier for being tired (1 = fresh). */
  fatigue: number;
  /** Cost multiplier for acting again this turn (1 = first action). */
  strain: number;
  spread: { perTurn: number; turns: number } | null; // `slowly`
}

/** Slider position (0..1) mapped onto the verb's power range. */
export function powerValue(verb: VerbRune, power: number): number {
  const p = Math.min(1, Math.max(0, power));
  return verb.power.min + (verb.power.max - verb.power.min) * p;
}

export function massOf(b: Bound): number {
  return b.kind === 'object' ? b.object.mass : b.kind === 'point' ? TUNING.reactions.fogAirMass : TUNING.physics.casterMass;
}

function temperatureOf(b: Bound): number {
  return b.kind === 'object' ? b.object.temperature : b.kind === 'point' ? AIR_TEMPERATURE : BODY_TEMPERATURE;
}

const AIR_TEMPERATURE = 12;

function materialOf(b: Bound) {
  const id = b.kind === 'object' ? b.object.material : b.kind === 'point' ? 'air' : 'flesh';
  const m = MATERIALS[id];
  if (!m) throw new Error(`Unknown material ${id}`);
  return m;
}

/** Work to tip a standing object over: raise its centre of mass, m·g·h/2. */
export function toppleCost(mass: number, height: number): number {
  return (mass * TUNING.physics.gravity * height) / 2;
}

/** Physics energy for one verb on the air at a spot. */
function airPhysics(verb: VerbRune, value: number, scale: number): number {
  const R = TUNING.reactions;
  switch (verb.costModel) {
    case 'kinetic':
      return airPushCost(R.gustVolume * scale, value);
    case 'thermal': {
      const air = MATERIALS.air!;
      return thermalCost(air, R.fogAirMass * scale, AIR_TEMPERATURE, AIR_TEMPERATURE + (verb.heatSign ?? 1) * value) * TUNING.physics.heatScale;
    }
    case 'lift':
      return liftCost(R.fogAirMass * scale, value);
    case 'stop':
      return R.smotherCost * scale;
    case 'ward':
      return 0;
  }
}

/** Physics energy for one verb on a fire: the flames, not the thing burning. */
function firePhysics(verb: VerbRune, o: Bound & { kind: 'object' }, value: number, scale: number): number {
  const R = TUNING.reactions;
  const material = MATERIALS[o.object.material]!;
  switch (verb.costModel) {
    case 'kinetic':
      return airPushCost(R.gustVolume * scale, value);
    case 'thermal': {
      const t0 = o.object.temperature;
      return thermalCost(material, fireMass(o.object), t0, t0 + (verb.heatSign ?? 1) * value) * TUNING.physics.heatScale;
    }
    case 'stop':
      return R.smotherCost;
    case 'lift':
    case 'ward':
      return 0;
  }
}

export interface VerbContext {
  /** The target rune names fire. */
  fire?: boolean;
  /** Area scale from modifiers. */
  scale?: number;
}

/** Physics energy for one verb on one bound target. `temps` tracks heat changes from earlier verbs. */
export function verbPhysics(verb: VerbRune, target: Bound, power: number, temps: Map<string, number>, ctx: VerbContext = {}): number {
  const value = powerValue(verb, power);
  const scale = ctx.scale ?? 1;
  if (target.kind === 'point') return airPhysics(verb, value, scale);
  if (ctx.fire && target.kind === 'object') return firePhysics(verb, target, value, scale);
  const mass = massOf(target);
  switch (verb.costModel) {
    case 'lift':
      return liftCost(mass, value);
    case 'kinetic':
      if (target.kind === 'object' && target.object.fallLength) return toppleCost(target.object.mass, target.object.fallLength);
      return kineticCost(mass, value);
    case 'thermal': {
      const id = boundId(target);
      const t0 = temps.get(id) ?? temperatureOf(target);
      const t1 = t0 + (verb.heatSign ?? 1) * value;
      temps.set(id, t1);
      const material = materialOf(target);
      // Wood catches from a small hot spot: only that spot is heated. A river: only its surface.
      // Something already burning: the whole fire must change, not a spot.
      const heated = target.kind === 'object' && target.object.burning && !target.object.destroyed
        ? fireMass(target.object)
        : target.kind === 'object' && material.ignitionMass
        ? Math.min(mass, material.ignitionMass)
        : target.kind === 'object' && target.object.thermalMass !== undefined ? target.object.thermalMass : mass;
      return thermalCost(material, heated, t0, t1) * TUNING.physics.heatScale;
    }
    case 'stop': {
      const speed = target.kind === 'object' ? target.object.speed : 0;
      return Math.max(TUNING.spells.stopMinimum, kineticCost(mass, speed));
    }
    case 'ward':
      return 0;
  }
}

/**
 * Price a spell: physics × distance × waste for each verb, left to right.
 * Wards use their own setup waste; `slowly` adds a surcharge and spreads the cost.
 */
export function priceSpell(
  state: Encounter,
  caster: Caster,
  spell: ParsedSpell,
  targets: readonly Bound[],
  params: CastParams,
): SpellPrice {
  const narrow = spell.modifiers.some((m) => m.effect === 'narrow');
  const waste = wasteMultiplier(caster) * (narrow ? TUNING.modifiers.narrowWaste : 1);
  const lines: CostLine[] = [];
  const temps = new Map<string, number>();
  const ctx: VerbContext = { fire: isFireRune(spell.target), scale: areaScale(spell) };

  for (const verb of spell.verbs) {
    if (!spell.target) {
      if (verb.noTarget === 'ward') {
        const pool = powerValue(verb, params.power);
        lines.push({
          verb: verb.id, targetId: null, physics: pool, distanceMult: 1,
          waste: TUNING.wards.setupWaste, total: pool * TUNING.wards.setupWaste,
        });
      } else if (verb.noTarget === 'air') {
        const physics = airPushCost(TUNING.physics.airPushVolume * (ctx.scale ?? 1), powerValue(verb, params.power));
        const aim = params.at ?? (params.aimAt ? findPosition(state, params.aimAt) : null);
        const mult = distanceMultiplier(aim ? distance(caster.position, aim) : 0);
        lines.push({ verb: verb.id, targetId: params.aimAt ?? null, physics, distanceMult: mult, waste, total: physics * mult * waste });
      }
      continue;
    }
    for (const target of targets) {
      const physics = verbPhysics(verb, target, params.power, temps, ctx);
      const mult = distanceMultiplier(distance(caster.position, boundPosition(target)));
      lines.push({ verb: verb.id, targetId: boundId(target), physics, distanceMult: mult, waste, total: physics * mult * waste });
    }
  }

  const physics = lines.reduce((s, l) => s + l.physics, 0);
  const raw = lines.reduce((s, l) => s + l.total, 0);
  // The body curve shapes spells, not wards (their strength is their price).
  const body = bodyFactors(state, caster);
  const share = curveShare(state, lines.filter((x) => x.verb !== 'block').reduce((s, x) => s + x.total, 0));
  for (const l of lines) if (l.verb !== 'block') l.total *= share;
  for (const l of lines) l.total *= body.fatigue * body.strain;
  let total = lines.reduce((s, l) => s + l.total, 0);
  let spread: SpellPrice['spread'] = null;
  if (spell.modifiers.some((m) => m.effect === 'spread')) {
    total *= TUNING.spells.slowlySurcharge;
    const turns = TUNING.spells.slowlyTurns;
    spread = { perTurn: total / turns, turns };
  }
  return { lines, physics, total, raw, fatigue: body.fatigue, strain: body.strain, spread };
}

/** What `joules` of raw effort or harm come to on the body (the curve applied; unchanged when it is off). */
export function onBody(state: Encounter, joules: number): number {
  return joules * curveShare(state, joules);
}

/** Raw cost after the body curve, as a factor of the raw cost (1 when the curve is off). */
function curveShare(state: Encounter, raw: number): number {
  const c = state.rules.bodyCurve;
  if (!c || raw <= 0) return 1;
  return (c.anchor * Math.pow(raw / c.anchor, c.exponent)) / raw;
}

/** Actions this caster has already taken this turn. */
export function actionsThisTurn(state: Encounter, caster: Caster): number {
  return state.turnStart?.casterId === caster.id ? state.turnStart.actions ?? 0 : 0;
}

/** Fatigue and strain multipliers for this caster's next spell. */
export function bodyFactors(state: Encounter, caster: Caster): { fatigue: number; strain: number } {
  const spent = caster.maxEnergy > 0 ? Math.min(1, Math.max(0, 1 - caster.energy / caster.maxEnergy)) : 0;
  const fatigue = 1 + (state.rules.fatigue ?? 0) * spent;
  const list = state.rules.strain;
  const n = actionsThisTurn(state, caster);
  const strain = list && list.length > 0 ? list[Math.min(n, list.length - 1)]! : 1;
  return { fatigue, strain };
}

export function findPosition(state: Encounter, id: string): { x: number; y: number } | null {
  const c = state.casters.find((x) => x.id === id);
  if (c) return c.position;
  const o = state.objects.find((x) => x.id === id);
  return o ? o.position : null;
}
