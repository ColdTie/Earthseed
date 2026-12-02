import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { applyRegen, gain, isCollapsed, isDrained, maxEnergyFor, regenFor, spend } from '../../src/engine';
import { caster } from './helpers';

describe('energy', () => {
  it('max energy grows with Stores', () => {
    expect(maxEnergyFor({ stores: 6, fitness: 1, mind: 1 })).toBeGreaterThan(maxEnergyFor({ stores: 5, fitness: 1, mind: 1 }));
  });
  it('spending past zero floors at 0 and collapses', () => {
    const c = caster();
    const paid = spend(c, c.maxEnergy * 2);
    expect(paid).toBe(c.maxEnergy);
    expect(c.energy).toBe(0);
    expect(isCollapsed(c)).toBe(true);
  });
  it('enters and leaves the Drained state at the low line', () => {
    const c = caster();
    c.energy = c.maxEnergy * TUNING.energy.lowLine;
    expect(isDrained(c)).toBe(false);
    c.energy -= 1;
    expect(isDrained(c)).toBe(true);
    gain(c, 2);
    expect(isDrained(c)).toBe(false);
  });
  it('gain and regen are capped at max', () => {
    const c = caster();
    c.energy = c.maxEnergy - 1;
    expect(applyRegen(c)).toBeCloseTo(1);
    expect(c.energy).toBe(c.maxEnergy);
  });
  it('regen grows with Stores', () => {
    expect(regenFor(caster({ stats: { stores: 8, fitness: 1, mind: 1 } }))).toBeGreaterThan(
      regenFor(caster({ stats: { stores: 2, fitness: 1, mind: 1 } })),
    );
  });
  it('negative amounts do nothing', () => {
    const c = caster();
    expect(spend(c, -5)).toBe(0);
    expect(gain(c, -5)).toBe(0);
    expect(c.energy).toBe(c.maxEnergy);
  });
});
