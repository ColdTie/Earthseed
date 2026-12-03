import { TUNING } from '../data/tuning';
import { ruleStops, WARDS } from '../data/wards';
import type { Caster, HitTag, Ward, WardType } from './types';
import { lowLine, spend } from './energy';

export function wardBudget(caster: Caster): number {
  return caster.maxEnergy * TUNING.wards.budgetShare;
}

export function wardSetupCost(pool: number): number {
  return pool * TUNING.wards.setupWaste;
}

/** The rule a ward of this type states. */
export function wardRule(type: WardType): string {
  return WARDS[type].rule;
}

/** Whether a ward of this type stops a hit with these tags (one tag or several). */
export function wardStops(type: WardType, tags: HitTag | readonly HitTag[]): boolean {
  return ruleStops(WARDS[type], typeof tags === 'string' ? [tags] : tags);
}

export interface HitOutcome {
  incoming: number;
  absorbedByPool: number;
  paidBySource: number;
  through: number;
  broken: string[]; // ids of wards that broke during this hit
  /** Types of wards whose rule met the hit, in the order they took it. */
  held: WardType[];
  /** Standing wards whose rule had a hole the hit went through. */
  passed: WardType[];
}

/**
 * A hit of `energy` joules carrying `tags` meets the caster's wards.
 * Each ward whose rule covers the hit drains its pool first, then its source: the
 * caster pays only down to their low line, a gem pays until empty. If neither can
 * cover the rest, the ward breaks and the remainder goes through.
 */
export function resolveHit(caster: Caster, tags: HitTag | readonly HitTag[], energy: number): HitOutcome {
  return resolveWards(caster.wards, caster, tags, energy);
}

/**
 * The same, for any list of wards paid for by `owner` (their energy or their gems).
 * Used for a mage's own wards and for the protection runes on a warded item.
 */
export function resolveWards(wards: Ward[], owner: Caster, tags: HitTag | readonly HitTag[], energy: number): HitOutcome {
  const list = typeof tags === 'string' ? [tags] : tags;
  const out: HitOutcome = { incoming: energy, absorbedByPool: 0, paidBySource: 0, through: energy, broken: [], held: [], passed: [] };
  let remaining = Math.max(0, energy);

  for (const ward of wards) {
    if (ward.broken) continue;
    if (!wardStops(ward.type, list)) {
      if (!out.passed.includes(ward.type)) out.passed.push(ward.type);
      continue;
    }
    if (remaining <= 0) continue;
    out.held.push(ward.type);

    const fromPool = Math.min(ward.pool, remaining);
    ward.pool -= fromPool;
    remaining -= fromPool;
    out.absorbedByPool += fromPool;

    if (remaining > 0) {
      const paid = paySource(owner, ward, remaining);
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
