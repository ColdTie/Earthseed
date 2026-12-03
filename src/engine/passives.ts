import { TUNING } from '../data/tuning';
import type { Caster } from './types';
import { guardWeight, isDrained, recoveryLine } from './energy';

const P = TUNING.passives;

// ── Quick Recovery (Stores) ────────────────────────────────────────────────

export function quickRecoveryShare(caster: Caster): number {
  return P.quickRecovery.refundBase + P.quickRecovery.refundPerStores * caster.stats.stores;
}

/** Refund owed for a spell of total cost `cost`; 0 below the threshold. Not capped here. */
export function quickRecoveryRefund(caster: Caster, cost: number): number {
  if (cost < caster.maxEnergy * P.quickRecovery.thresholdShare) return 0;
  return cost * quickRecoveryShare(caster);
}

// ── Rebound (Fitness) ─────────────────────────────────────────────────────

export function reboundWasteCut(caster: Caster): number {
  const r = P.rebound;
  return Math.min(r.wasteCutMax, r.wasteCutBase + r.wasteCutPerFitness * caster.stats.fitness);
}

/**
 * Track Drained → recovered transitions. Call after any energy change.
 * Returns true if Rebound triggered.
 */
export function updateRebound(caster: Caster): boolean {
  const rb = caster.rebound;
  if (isDrained(caster)) {
    rb.wasDrained = true;
    return false;
  }
  if (rb.wasDrained && caster.energy >= recoveryLine(caster) && rb.cooldownTurns === 0) {
    rb.wasDrained = false;
    rb.activeTurns = P.rebound.durationTurns;
    rb.cooldownTurns = P.rebound.cooldownTurns;
    return true;
  }
  return false;
}

/** Count down Rebound timers at the start of the caster's own turn. */
export function tickRebound(caster: Caster): void {
  const rb = caster.rebound;
  if (rb.activeTurns > 0) rb.activeTurns -= 1;
  if (rb.cooldownTurns > 0) rb.cooldownTurns -= 1;
}

/**
 * The caster's waste multiplier. Physics is always paid in full;
 * Rebound only trims the waste on top of it.
 */
export function wasteMultiplier(caster: Caster): number {
  const base = Math.max(TUNING.waste.min, caster.waste) + (caster.soakedTurns > 0 ? TUNING.world.soakedWaste : 0);
  if (caster.rebound.activeTurns <= 0) return base;
  return 1 + (base - 1) * (1 - reboundWasteCut(caster));
}

// ── Composure (Mind) and Guard ───────────────────────────────────────────

export function baseGuard(caster: Caster): number {
  return (P.composure.guardBase + P.composure.guardPerMind * caster.stats.mind) * (1 + (caster.mindShield ?? 0));
}

export function composureKeepShare(caster: Caster): number {
  return Math.min(1, P.composure.keepShareBase + P.composure.keepSharePerMind * caster.stats.mind);
}

/** Current mind defense. Drained (open) minds keep only the Composure share. */
export function guard(caster: Caster): number {
  const g = baseGuard(caster) * (1 - guardWeight(caster));
  return isDrained(caster) ? g * composureKeepShare(caster) : g;
}

// ── Snapshot for the HUD ──────────────────────────────────────────────────

export type ReboundPhase = 'idle' | 'primed' | 'active' | 'cooldown';

export interface PassiveStatus {
  quickRecovery: { threshold: number; share: number; qualifies: boolean };
  rebound: { phase: ReboundPhase; turns: number; wasteCut: number };
  composure: { guard: number; baseGuard: number; open: boolean };
}

/** Everything the passive indicators need. `previewCost` is the spell being built, if any. */
export function passiveStatus(caster: Caster, previewCost = 0): PassiveStatus {
  const threshold = caster.maxEnergy * P.quickRecovery.thresholdShare;
  const rb = caster.rebound;
  const phase: ReboundPhase =
    rb.activeTurns > 0 ? 'active' : rb.cooldownTurns > 0 ? 'cooldown' : rb.wasDrained || isDrained(caster) ? 'primed' : 'idle';
  return {
    quickRecovery: { threshold, share: quickRecoveryShare(caster), qualifies: previewCost >= threshold && previewCost > 0 },
    rebound: {
      phase,
      turns: phase === 'active' ? rb.activeTurns : phase === 'cooldown' ? rb.cooldownTurns : 0,
      wasteCut: reboundWasteCut(caster),
    },
    composure: { guard: guard(caster), baseGuard: baseGuard(caster), open: isDrained(caster) },
  };
}
