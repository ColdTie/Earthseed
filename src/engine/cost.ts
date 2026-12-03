import { TUNING } from '../data/tuning';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, VerbRune, WorldObject } from './types';
import type { ParsedSpell } from './parser';
import { type Bound, boundId, boundPosition, isAirTarget } from './binding';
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
  spread: { perTurn: number; turns: number } | null; // `slowly`
}

/** Slider position (0..1) mapped onto the verb's power range. */
export function powerValue(verb: VerbRune, power: number): number {
  const p = Math.min(1, Math.max(0, power));
  return verb.power.min + (verb.power.max - verb.power.min) * p;
}

export function massOf(b: Bound): number {
  return b.kind === 'object' ? b.object.mass : TUNING.physics.casterMass;
}

function temperatureOf(b: Bound): number {
  return b.kind === 'object' ? b.object.temperature : BODY_TEMPERATURE;
}

function materialOf(b: Bound) {
  const id = b.kind === 'object' ? b.object.material : 'flesh';
  const m = MATERIALS[id];
  if (!m) throw new Error(`Unknown material ${id}`);
  return m;
}

/** Work to carry a lifted load sideways: m·g·d × a carry factor. */
export function carryCost(mass: number, d: number): number {
  return mass * TUNING.physics.gravity * Math.max(0, d) * TUNING.physics.carryFactor;
}

/** Work to tip a standing object over: raise its centre of mass, m·g·h/2. */
export function toppleCost(mass: number, height: number): number {
  return (mass * TUNING.physics.gravity * height) / 2;
}

/** The mass a thermal verb works on: the ignition spot of wood, a `narrow` part, or the whole thing. */
export function heatedMass(target: Bound, narrow: boolean): number {
  const mass = massOf(target);
  if (target.kind !== 'object') return mass;
  const material = materialOf(target);
  // Wood catches from a small hot spot: only that spot is heated.
  let m = material.ignitionMass ? Math.min(mass, material.ignitionMass) : mass;
  if (narrow) m = Math.min(m, TUNING.world.narrowMass);
  return m;
}

/** Physics energy for one verb on one bound target. `temps` tracks heat changes from earlier verbs. */
/** Flowing water (a river strip that is neither frozen nor lifted): held, not stopped. */
export function flowing(o: WorldObject): boolean {
  return !!o.river && !o.destroyed && o.temperature >= 0 && o.height === 0;
}

/** Holding a strip of river against its flow for a turn (spec 3.4). */
export function holdFlowCost(): number {
  const W = TUNING.world;
  return kineticCost(W.riverFlowMass, W.riverFlowSpeed) * W.flowHoldFactor;
}

export function verbPhysics(verb: VerbRune, target: Bound, power: number, temps: Map<string, number>, narrow = false): number {
  const value = powerValue(verb, power);
  const mass = massOf(target);
  switch (verb.costModel) {
    case 'lift':
      return liftCost(mass, value);
    case 'kinetic':
      if (target.kind === 'object' && target.object.fallLength) return toppleCost(target.object.mass, target.object.fallLength);
      // Steering flames moves hot air, not the burning thing.
      if (target.kind === 'object' && target.object.burning && target.object.fixed) return airPushCost(TUNING.physics.airPushVolume, value);
      return kineticCost(mass, value);
    case 'thermal': {
      const id = boundId(target);
      const t0 = temps.get(id) ?? temperatureOf(target);
      const t1 = t0 + (verb.heatSign ?? 1) * value;
      temps.set(id, t1);
      const material = materialOf(target);
      return thermalCost(material, heatedMass(target, narrow), t0, t1) * TUNING.physics.heatScale;
    }
    case 'stop': {
      if (target.kind === 'object' && flowing(target.object)) return holdFlowCost();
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
  const waste = wasteMultiplier(caster);
  const lines: CostLine[] = [];
  const temps = new Map<string, number>();
  const narrow = spell.modifiers.some((m) => m.effect === 'narrow');
  const wide = spell.modifiers.some((m) => m.effect === 'wide');

  for (const verb of spell.verbs) {
    if (spell.target && isAirTarget(spell)) {
      // The air at the aim: a volume moved (push), heated or cooled.
      const volume = airVolume(wide, narrow);
      const aim = aimPosition(state, params);
      const mult = distanceMultiplier(aim ? distance(caster.position, aim) : 0);
      const physics = airPhysics(verb, volume, powerValue(verb, params.power), temps);
      lines.push({ verb: verb.id, targetId: params.aimAt ?? null, physics, distanceMult: mult, waste, total: physics * mult * waste });
      continue;
    }
    if (!spell.target) {
      if (verb.noTarget === 'ward') {
        const pool = powerValue(verb, params.power);
        lines.push({
          verb: verb.id, targetId: null, physics: pool, distanceMult: 1,
          waste: TUNING.wards.setupWaste, total: pool * TUNING.wards.setupWaste,
        });
      } else if (verb.noTarget === 'air') {
        const physics = airPushCost(TUNING.physics.airPushVolume, powerValue(verb, params.power));
        const aim = aimPosition(state, params);
        const mult = distanceMultiplier(aim ? distance(caster.position, aim) : 0);
        lines.push({ verb: verb.id, targetId: params.aimAt ?? null, physics, distanceMult: mult, waste, total: physics * mult * waste });
      }
      continue;
    }
    const over = verb.costModel === 'lift' ? aimPosition(state, params) : null;
    for (const target of targets) {
      let physics = verbPhysics(verb, target, params.power, temps, narrow);
      // Lifting over an aim adds the work of carrying the load there (spec 3.4).
      if (over && boundId(target) !== params.aimAt && !(target.kind === 'object' && target.object.river)) physics += carryCost(massOf(target), distance(boundPosition(target), over));
      const mult = distanceMultiplier(distance(caster.position, boundPosition(target)));
      lines.push({ verb: verb.id, targetId: boundId(target), physics, distanceMult: mult, waste, total: physics * mult * waste });
    }
  }

  const physics = lines.reduce((s, l) => s + l.physics, 0);
  let total = lines.reduce((s, l) => s + l.total, 0);
  let spread: SpellPrice['spread'] = null;
  if (spell.modifiers.some((m) => m.effect === 'spread')) {
    total *= TUNING.spells.slowlySurcharge;
    const turns = TUNING.spells.slowlyTurns;
    spread = { perTurn: total / turns, turns };
  }
  return { lines, physics, total, spread };
}

/** m³ of air an `air` spell works on. */
export function airVolume(wide: boolean, narrow: boolean): number {
  const W = TUNING.world;
  return W.airVolume * (wide ? W.airWide : narrow ? W.airNarrow : 1);
}

/** Physics for a verb on a volume of air: push moves it, heat and cool change its temperature. */
export function airPhysics(verb: VerbRune, volume: number, value: number, temps: Map<string, number>): number {
  const air = MATERIALS.air!;
  const mass = TUNING.physics.airDensity * volume;
  switch (verb.costModel) {
    case 'kinetic':
      return kineticCost(mass, value);
    case 'thermal': {
      const t0 = temps.get('air') ?? TUNING.world.airTemperature;
      const t1 = t0 + (verb.heatSign ?? 1) * value;
      temps.set('air', t1);
      return thermalCost(air, mass, t0, t1) * TUNING.physics.heatScale;
    }
    case 'lift':
      return liftCost(mass, value);
    case 'stop':
      return TUNING.spells.stopMinimum;
    case 'ward':
      return 0;
  }
}

/** Where a spell is aimed: a mage or object, or a point on the ground. */
export function aimPosition(state: Encounter, params: CastParams): { x: number; y: number } | null {
  if (params.aimAt) return findPosition(state, params.aimAt);
  return params.aimPoint ? { ...params.aimPoint } : null;
}

export function findPosition(state: Encounter, id: string): { x: number; y: number } | null {
  const c = state.casters.find((x) => x.id === id);
  if (c) return c.position;
  const o = state.objects.find((x) => x.id === id);
  return o ? o.position : null;
}
