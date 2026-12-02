import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../../src/data/materials';
import { TUNING } from '../../src/data/tuning';
import { airPushCost, distanceMultiplier, kineticCost, liftCost, phaseAt, slideDistance, thermalCost } from '../../src/engine';

const water = MATERIALS.water!;

describe('physics prices', () => {
  it('lift is m·g·h', () => {
    expect(liftCost(500, 2)).toBeCloseTo(9800);
    expect(liftCost(10, -3)).toBe(0);
  });
  it('push is ½·m·v²', () => {
    expect(kineticCost(10, 20)).toBeCloseTo(2000);
  });
  it('air push prices a volume of air', () => {
    expect(airPushCost(3, 10)).toBeCloseTo(0.5 * TUNING.physics.airDensity * 3 * 100);
  });
  it('heating water with no phase change is m·c·ΔT', () => {
    expect(thermalCost(water, 1, 20, 70)).toBeCloseTo(4186 * 50);
  });
  it('cooling costs the same as heating over the same range', () => {
    expect(thermalCost(water, 1, 70, 20)).toBeCloseTo(thermalCost(water, 1, 20, 70));
  });
  it('freezing adds latent heat of fusion', () => {
    const e = thermalCost(water, 1, 10, -10);
    expect(e).toBeCloseTo(4186 * 10 + 334_000 + 2100 * 10);
  });
  it('ice to steam adds both latent heats', () => {
    const e = thermalCost(water, 1, -10, 110);
    expect(e).toBeCloseTo(2100 * 10 + 334_000 + 4186 * 100 + 2_260_000 + 2010 * 10);
  });
  it('landing exactly on the melting point does not freeze', () => {
    expect(phaseAt(water, 0)).toBe('liquid');
    expect(thermalCost(water, 1, 10, 0)).toBeCloseTo(41_860);
  });
  it('no change costs nothing', () => {
    expect(thermalCost(water, 5, 30, 30)).toBe(0);
  });
  it('distance multiplier starts at 1 and keeps rising', () => {
    expect(distanceMultiplier(0)).toBe(1);
    let last = 1;
    for (let d = 1; d <= 30; d++) {
      const m = distanceMultiplier(d);
      expect(m).toBeGreaterThan(last);
      last = m;
    }
  });
  it('slide distance grows with energy', () => {
    expect(slideDistance(0, 70)).toBe(0);
    expect(slideDistance(2000, 70)).toBeGreaterThan(slideDistance(1000, 70));
  });
});
