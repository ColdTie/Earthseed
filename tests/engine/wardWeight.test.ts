import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { baseGuard, composureKeepShare, guard, guardWeight, regenFor, regenWeight, type Caster, type WardType } from '../../src/engine';
import { caster } from './helpers';

const W = TUNING.wardWeight;
function warded(...wards: [WardType, number][]): Caster {
  const c = caster();
  wards.forEach(([type, pool], k) => c.wards.push({ id: `w${k}`, type, pool, source: { kind: 'caster' }, broken: false }));
  return c;
}

describe('ward weight', () => {
  it('no wards, no weight', () => {
    const c = caster();
    expect(regenWeight(c)).toBe(0);
    expect(guardWeight(c)).toBe(0);
  });
  it('physical wards slow regen in proportion to their strength', () => {
    const bare = caster();
    const c = warded(['object', bare.maxEnergy * 0.1]);
    expect(regenWeight(c)).toBeCloseTo(0.1 * W.regenCutPerShare);
    expect(regenFor(c)).toBeCloseTo(regenFor(bare) * (1 - 0.1 * W.regenCutPerShare));
    const heavier = warded(['object', bare.maxEnergy * 0.1], ['body', bare.maxEnergy * 0.1]);
    expect(regenFor(heavier)).toBeLessThan(regenFor(c));
  });
  it('elemental wards lower Guard, not regen', () => {
    const bare = caster();
    const c = warded(['elemental', bare.maxEnergy * 0.1]);
    expect(regenFor(c)).toBeCloseTo(regenFor(bare));
    expect(guard(c)).toBeCloseTo(baseGuard(c) * (1 - 0.1 * W.guardCutPerShare));
  });
  it('the weight drops as wards are worn down, and broken wards weigh nothing', () => {
    const c = warded(['object', 20_000]);
    const full = regenWeight(c);
    c.wards[0]!.pool = 5_000;
    expect(regenWeight(c)).toBeLessThan(full);
    c.wards[0]!.broken = true;
    expect(regenWeight(c)).toBe(0);
  });
  it('never cuts more than the caps', () => {
    const c = warded(['object', 1e9], ['elemental', 1e9]);
    expect(regenWeight(c)).toBe(W.regenCutMax);
    expect(guardWeight(c)).toBe(W.guardCutMax);
  });
  it('an open mind still keeps only its Composure share of the (lowered) Guard', () => {
    const c = warded(['elemental', 10_000]);
    c.energy = 1;
    expect(guard(c)).toBeCloseTo(baseGuard(c) * (1 - guardWeight(c)) * composureKeepShare(c));
  });
});
