import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import {
  baseGuard, composureKeepShare, guard, quickRecoveryRefund, quickRecoveryShare,
  reboundWasteCut, tickRebound, updateRebound, wasteMultiplier,
} from '../../src/engine';
import { caster } from './helpers';

const QR = TUNING.passives.quickRecovery;
const RB = TUNING.passives.rebound;

describe('Quick Recovery', () => {
  it('triggers at the threshold and not below it', () => {
    const c = caster();
    const threshold = c.maxEnergy * QR.thresholdShare;
    expect(quickRecoveryRefund(c, threshold - 1)).toBe(0);
    expect(quickRecoveryRefund(c, threshold)).toBeCloseTo(threshold * quickRecoveryShare(c));
  });
  it('grows with Stores', () => {
    expect(quickRecoveryShare(caster({ stats: { stores: 9, fitness: 1, mind: 1 } }))).toBeGreaterThan(
      quickRecoveryShare(caster({ stats: { stores: 1, fitness: 1, mind: 1 } })),
    );
  });
});

describe('Rebound', () => {
  it('triggers only after climbing from Drained back above the recovery line', () => {
    const c = caster();
    c.energy = c.maxEnergy * 0.6;
    expect(updateRebound(c)).toBe(false); // never drained
    c.energy = c.maxEnergy * 0.1;
    expect(updateRebound(c)).toBe(false);
    c.energy = c.maxEnergy * 0.4; // out of Drained, below recovery line
    expect(updateRebound(c)).toBe(false);
    c.energy = c.maxEnergy * TUNING.energy.recoveryLine;
    expect(updateRebound(c)).toBe(true);
    expect(c.rebound.activeTurns).toBe(RB.durationTurns);
  });
  it('lowers waste but never the physics', () => {
    const c = caster();
    const before = wasteMultiplier(c);
    c.rebound.activeTurns = 1;
    const during = wasteMultiplier(c);
    expect(during).toBeLessThan(before);
    expect(during).toBeGreaterThanOrEqual(1);
    expect(during).toBeCloseTo(1 + (before - 1) * (1 - reboundWasteCut(c)));
  });
  it('with no waste left, Rebound changes nothing', () => {
    const c = caster({ waste: 1 });
    c.rebound.activeTurns = 2;
    expect(wasteMultiplier(c)).toBe(1);
  });
  it('honours its cooldown', () => {
    const c = caster();
    c.rebound.wasDrained = true;
    c.rebound.cooldownTurns = 1;
    c.energy = c.maxEnergy;
    expect(updateRebound(c)).toBe(false);
    tickRebound(c);
    expect(updateRebound(c)).toBe(true);
  });
  it('expires on time', () => {
    const c = caster();
    c.rebound.activeTurns = RB.durationTurns;
    for (let i = 0; i < RB.durationTurns; i++) tickRebound(c);
    expect(c.rebound.activeTurns).toBe(0);
    tickRebound(c);
    expect(c.rebound.activeTurns).toBe(0);
  });
});

describe('Composure and Guard', () => {
  it('Guard grows with Mind', () => {
    expect(baseGuard(caster({ stats: { stores: 1, fitness: 1, mind: 8 } }))).toBeGreaterThan(
      baseGuard(caster({ stats: { stores: 1, fitness: 1, mind: 2 } })),
    );
  });
  it('Guard drops while Drained by the Composure share', () => {
    const c = caster();
    expect(guard(c)).toBe(baseGuard(c));
    c.energy = 1;
    expect(guard(c)).toBeCloseTo(baseGuard(c) * composureKeepShare(c));
    expect(guard(c)).toBeLessThan(baseGuard(c));
  });
  it('keep share never exceeds 1', () => {
    expect(composureKeepShare(caster({ stats: { stores: 1, fitness: 1, mind: 100 } }))).toBe(1);
  });
});
