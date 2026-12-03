import { TUNING } from '../data/tuning';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, VerbRune } from './types';
import type { ParsedSpell } from './parser';
import { type Bound, boundId, boundPosition } from './binding';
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

/** Physics energy for one verb on one bound target. `temps` tracks heat changes from earlier verbs. */
export function verbPhysics(verb: VerbRune, target: Bound, power: number, temps: Map<string, number>): number {
  const value = powerValue(verb, power);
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
      // Wood catches from a small hot spot: only that spot is heated.
      const heated = target.kind === 'object' && material.ignitionMass ? Math.min(mass, material.ignitionMass) : mass;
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
  const waste = wasteMultiplier(caster);
  const lines: CostLine[] = [];
  const temps = new Map<string, number>();

  for (const verb of spell.verbs) {
    if (!spell.target) {
      if (verb.noTarget === 'ward') {
        const pool = powerValue(verb, params.power);
        lines.push({
          verb: verb.id, targetId: null, physics: pool, distanceMult: 1,
          waste: TUNING.wards.setupWaste, total: pool * TUNING.wards.setupWaste,
        });
      } else if (verb.noTarget === 'air') {
        const physics = airPushCost(TUNING.physics.airPushVolume, powerValue(verb, params.power));
        const aim = params.aimAt ? findPosition(state, params.aimAt) : null;
        const mult = distanceMultiplier(aim ? distance(caster.position, aim) : 0);
        lines.push({ verb: verb.id, targetId: params.aimAt ?? null, physics, distanceMult: mult, waste, total: physics * mult * waste });
      }
      continue;
    }
    const over = verb.costModel === 'lift' && params.aimAt ? findPosition(state, params.aimAt) : null;
    for (const target of targets) {
      let physics = verbPhysics(verb, target, params.power, temps);
      // Lifting over an aim adds the work of carrying the load there (spec 3.4).
      if (over && boundId(target) !== params.aimAt) physics += carryCost(massOf(target), distance(boundPosition(target), over));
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

export function findPosition(state: Encounter, id: string): { x: number; y: number } | null {
  const c = state.casters.find((x) => x.id === id);
  if (c) return c.position;
  const o = state.objects.find((x) => x.id === id);
  return o ? o.position : null;
}
