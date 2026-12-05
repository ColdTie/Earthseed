import { describe, expect, it } from 'vitest';
import { bodyCost, deepSleepForce, sleepCost, sleepDegrees, sleepRaw, sleepTurns } from '../../src/engine';
import { TUNING } from '../../src/data/tuning';

const S = TUNING.sleep;

describe('the sleep spell, priced from physics', () => {
  it('the slider runs from the lightest to the deepest shift, and no further', () => {
    expect(sleepDegrees(0)).toBeCloseTo(S.minDegrees);
    expect(sleepDegrees(1)).toBeCloseTo(S.maxDegrees);
    expect(sleepDegrees(-1)).toBeCloseTo(S.minDegrees);
    expect(sleepDegrees(2)).toBeCloseTo(S.maxDegrees);
  });

  it('pays for the heat: mass × specific heat × degrees, with the waste, through the body curve', () => {
    for (const f of [0, 0.4, 1]) {
      const raw = S.headMassKg * S.specificHeat * sleepDegrees(f) * TUNING.body.waste;
      expect(sleepRaw(f)).toBeCloseTo(raw);
      expect(sleepCost(f)).toBeCloseTo(bodyCost(raw));
    }
  });

  it('costs a felt share of the body: under a tenth for a doze, about a sixth till morning', () => {
    const share = (f: number) => sleepCost(f) / TUNING.body.abelMax;
    expect(share(0)).toBeGreaterThan(0.08);
    expect(share(0)).toBeLessThan(0.1);
    expect(share(deepSleepForce())).toBeGreaterThan(0.14);
    expect(share(deepSleepForce())).toBeLessThan(0.16);
  });

  it('more strength always costs more', () => {
    let last = 0;
    for (let k = 0; k <= 20; k++) {
      const c = sleepCost(k / 20);
      expect(c).toBeGreaterThan(last);
      last = c;
    }
  });

  it('past the mark he sleeps till morning; short of it he dozes, longer the more is spent', () => {
    expect(sleepTurns(deepSleepForce())).toBeNull();
    expect(sleepTurns(1)).toBeNull();
    expect(sleepTurns(0)).toBe(Math.floor(S.minDegrees * S.dozeTurnsPerDegree));
    let last = 0;
    for (let k = 0; k < 100; k++) {
      const f = (k / 100) * deepSleepForce();
      const turns = sleepTurns(f);
      expect(turns).not.toBeNull();
      expect(turns!).toBeGreaterThanOrEqual(Math.max(1, last));
      last = turns!;
    }
    expect(sleepTurns(deepSleepForce() - 0.01)).not.toBeNull();
  });

  it('the mark sits inside the slider', () => {
    expect(deepSleepForce()).toBeGreaterThan(0);
    expect(deepSleepForce()).toBeLessThan(1);
  });
});
