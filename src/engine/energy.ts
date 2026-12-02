import { TUNING } from '../data/tuning';
import type { Caster, Stats } from './types';

const E = TUNING.energy;

export function maxEnergyFor(stats: Stats): number {
  return E.maxBase + E.maxPerStores * stats.stores;
}

export function regenFor(caster: Caster): number {
  return caster.maxEnergy * (E.regenShareBase + E.regenSharePerStores * caster.stats.stores);
}

export function lowLine(caster: Caster): number {
  return caster.maxEnergy * E.lowLine;
}

export function recoveryLine(caster: Caster): number {
  return caster.maxEnergy * E.recoveryLine;
}

export function isDrained(caster: Caster): boolean {
  return caster.energy < lowLine(caster);
}

export function isCollapsed(caster: Caster): boolean {
  return caster.energy <= 0;
}

/** Spend energy. Overspending is allowed; energy floors at 0 (collapse). Returns the amount actually paid. */
export function spend(caster: Caster, amount: number): number {
  const paid = Math.min(caster.energy, Math.max(0, amount));
  caster.energy = Math.max(0, caster.energy - Math.max(0, amount));
  return paid;
}

/** Gain energy, capped at max. Returns the amount actually gained. */
export function gain(caster: Caster, amount: number): number {
  const before = caster.energy;
  caster.energy = Math.min(caster.maxEnergy, caster.energy + Math.max(0, amount));
  return caster.energy - before;
}

export function applyRegen(caster: Caster): number {
  return gain(caster, regenFor(caster));
}
