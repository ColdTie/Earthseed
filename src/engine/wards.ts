import { TUNING } from '../data/tuning';
import { WARDS } from '../data/wards';
import type { Caster, Threat, Ward, WardType } from './types';
import { lowLine, spend } from './energy';

export function wardBudget(caster: Caster): number {
  return caster.maxEnergy * TUNING.wards.budgetShare;
}

export function wardSetupCost(pool: number): number {
  return pool * TUNING.wards.setupWaste;
}

export function wardStops(type: WardType, threat: Threat): boolean {
  return WARDS[type].stops.includes(threat);
}

export interface HitOutcome {
  incoming: number;
  absorbedByPool: number;
  paidBySource: number;
  through: number;
  broken: string[]; // ids of wards that broke during this hit
}

/**
 * A hit of `energy` joules of kind `threat` meets the caster's wards.
 * Each matching ward drains its pool first, then its source: the caster pays
 * only down to their low line, a gem pays until empty. If neither can cover
 * the rest, the ward breaks and the remainder goes through.
 */
export function resolveHit(caster: Caster, threat: Threat, energy: number): HitOutcome {
  return resolveWards(caster.wards, caster, threat, energy);
}

/**
 * The same, for any list of wards paid for by `owner` (their energy or their gems).
 * Used for a mage's own wards and for the protection runes on a warded item.
 */
export function resolveWards(wards: Ward[], owner: Caster, threat: Threat, energy: number): HitOutcome {
  const caster = owner;
  const out: HitOutcome = { incoming: energy, absorbedByPool: 0, paidBySource: 0, through: energy, broken: [] };
  let remaining = Math.max(0, energy);

  for (const ward of wards) {
    if (remaining <= 0) break;
    if (ward.broken || !wardStops(ward.type, threat)) continue;

    const fromPool = Math.min(ward.pool, remaining);
    ward.pool -= fromPool;
    remaining -= fromPool;
    out.absorbedByPool += fromPool;

    if (remaining > 0) {
      const paid = paySource(caster, ward, remaining);
      remaining -= paid;
      out.paidBySource += paid;
    }
    if (remaining > 0) {
      ward.broken = true;
      out.broken.push(ward.id);
    }
  }
  out.through = remaining;
  return out;
}

function paySource(caster: Caster, ward: Ward, amount: number): number {
  if (ward.source.kind === 'gem') {
    const gemId = ward.source.gemId;
    const gem = caster.gems.find((g) => g.id === gemId);
    if (!gem) return 0;
    const paid = Math.min(gem.energy, amount);
    gem.energy -= paid;
    return paid;
  }
  const available = Math.max(0, caster.energy - lowLine(caster));
  const paid = Math.min(available, amount);
  spend(caster, paid);
  return paid;
}
