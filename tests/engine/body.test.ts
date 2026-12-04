import { describe, expect, it } from 'vitest';
import { bodyCost, launchRaw, pushCost } from '../../src/engine';
import { TUNING } from '../../src/data/tuning';

describe('body curve', () => {
  it('costs nothing for no effort', () => {
    expect(bodyCost(0)).toBe(0);
    expect(bodyCost(-5)).toBe(0);
  });
  it('maps the raw anchor to the body anchor', () => {
    expect(bodyCost(TUNING.body.rawAnchor)).toBeCloseTo(TUNING.body.bodyAnchor);
  });
  it('keeps physics order: more effort always costs more', () => {
    let last = 0;
    for (const raw of [10, 100, 1_000, 10_000, 100_000]) {
      const c = bodyCost(raw);
      expect(c).toBeGreaterThan(last);
      last = c;
    }
  });
  it('a launch costs ½mv² times the waste', () => {
    expect(launchRaw(100, 2)).toBeCloseTo(0.5 * 100 * 4 * TUNING.body.waste);
  });
  it('a pressure push on a soldier costs a felt 4–25% of the body across the whole slider', () => {
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const share = pushCost(TUNING.soldier.massKg, f) / TUNING.body.abelMax;
      expect(share).toBeGreaterThanOrEqual(0.04);
      expect(share).toBeLessThanOrEqual(0.25);
    }
  });
});
