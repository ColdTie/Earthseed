/**
 * `fuel`: pay for a spell with a fire's heat instead of your own body.
 * The caster draws heat out of the flames and turns part of it into the spell;
 * the fire cools by all the heat drawn, and goes out if it drops below its ignition point.
 */
import { TUNING } from '../data/tuning';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, Vec2, WorldObject } from './types';
import { aimPoint, type Bound } from './binding';
import { canSee } from './clouds';
import { extinguish, fireMass, ignitionPoint, isBurning } from './fire';
import { objectName, recordEvent } from './hazards';
import { vael, log } from './log';
import { distance } from './physics';

const F = TUNING.fuel;

/** Heat per °C of a fire's flames, in the same scaled joules spells are priced in. */
function heatPerDegree(o: WorldObject): number {
  const c = MATERIALS[o.material]?.specificHeat.solid ?? 0; // fuels (wood, grass) burn as solids
  return fireMass(o) * c * TUNING.physics.heatScale;
}

/** Usable energy a burning thing can give right now. */
export function fireEnergy(o: WorldObject): number {
  if (!isBurning(o)) return 0;
  return Math.max(0, o.temperature - F.floorTemp) * heatPerDegree(o) * F.drawEfficiency;
}

/** Where the spell does its work: the spot or mage it is aimed at, else its first target, else the caster. */
function destination(caster: Caster, params: CastParams, targets: readonly Bound[]): Vec2 {
  if (params.at) return params.at;
  const t = targets[0];
  if (t?.kind === 'object') return t.object.position;
  if (t?.kind === 'caster') return t.caster.position;
  if (t?.kind === 'point') return t.at;
  return caster.position;
}

/** The fire that pays: the one named, or the burning thing nearest where the spell lands. In reach and in sight. */
export function fuelSource(state: Encounter, caster: Caster, params: CastParams, targets: readonly Bound[]): WorldObject | null {
  const usable = (o: WorldObject) => isBurning(o) && distance(caster.position, o.position) <= TUNING.distance.maxRange && canSee(state, caster.position, o.position, o.id);
  if (params.sourceId) {
    const o = state.objects.find((x) => x.id === params.sourceId);
    return o && usable(o) ? o : null;
  }
  const aimed = params.aimAt ? aimPoint(state, { aimAt: params.aimAt }) : null;
  const to = aimed ?? destination(caster, params, targets);
  let best: WorldObject | null = null;
  let bestD = Infinity;
  for (const o of state.objects) {
    if (!usable(o)) continue;
    const d = distance(o.position, to);
    if (d < bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

/**
 * Draw up to `amount` of usable energy from a fire. Returns what it paid; the
 * caster pays the rest. The fire cools by the heat drawn and may go out.
 */
export function drawFuel(state: Encounter, caster: Caster, o: WorldObject, amount: number): number {
  const paid = Math.min(amount, fireEnergy(o));
  if (paid <= 0) return 0;
  const cooled = paid / F.drawEfficiency / heatPerDegree(o);
  o.temperature -= cooled;
  recordEvent(state, { type: 'fuel', id: o.id, amount: paid, cooled });
  const name = objectName(o);
  const point = ignitionPoint(o);
  if (point !== undefined && o.temperature < point) {
    extinguish(state, o);
    log(state, caster.id, `${caster.name} draws ${vael(paid)} of heat from the burning ${name}, and its fire gutters out.`);
  } else {
    log(state, caster.id, `${caster.name} draws ${vael(paid)} of heat from the burning ${name} (it cools ${cooled.toFixed(0)} °C).`);
  }
  return paid;
}
