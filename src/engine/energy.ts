import { TUNING } from '../data/tuning';
import type { Caster, Stats } from './types';

const E = TUNING.energy;

export function maxEnergyFor(stats: Stats): number {
  return E.maxBase + E.maxPerStores * stats.stores;
}

/** Strength still standing in a caster's own unbroken wards of these types, as a share of max energy. */
function wardShare(caster: Caster, types: readonly string[]): number {
  const pool = caster.wards.filter((w) => !w.broken && types.includes(w.type)).reduce((s, w) => s + w.pool, 0);
  return pool / Math.max(1, caster.maxEnergy);
}

/** Share of regen lost to the weight of physical wards (object, body). Heavier warding, slower recovery. */
export function regenWeight(caster: Caster): number {
  const W = TUNING.wardWeight;
  return Math.min(W.regenCutMax, wardShare(caster, ['object', 'body']) * W.regenCutPerShare);
}

/** Share of Guard lost to the weight of elemental wards: holding off heat spreads the mind thin. */
export function guardWeight(caster: Caster): number {
  const W = TUNING.wardWeight;
  return Math.min(W.guardCutMax, wardShare(caster, ['elemental']) * W.guardCutPerShare);
}

/** Energy regained at the start of each own turn: Stores sets it, physical wards weigh it down. */
export function regenFor(caster: Caster, rules?: { regenScale?: number }): number {
  const base = caster.maxEnergy * (E.regenShareBase + E.regenSharePerStores * caster.stats.stores) * (rules?.regenScale ?? 1);
  return base * (1 - regenWeight(caster));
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

export function applyRegen(caster: Caster, rules?: { regenScale?: number }): number {
  return gain(caster, regenFor(caster, rules));
}
