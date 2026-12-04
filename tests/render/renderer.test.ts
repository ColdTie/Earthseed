import { describe, expect, it } from 'vitest';
import { LOOK } from '../../src/data/look';
import { pixelRatioFor } from '../../src/render/renderer';

describe('pixel ratio', () => {
  it('is the screen density on a phone, capped at the sharpest ratio drawn', () => {
    expect(pixelRatioFor(390, 844, 3)).toBe(LOOK.render.maxPixelRatio);
    expect(pixelRatioFor(390, 844, 2)).toBe(2);
  });
  it('is 1 on an ordinary screen', () => {
    expect(pixelRatioFor(1366, 768, 1)).toBe(1);
  });
  it('keeps a large high-density screen within the pixel budget', () => {
    const r = pixelRatioFor(2560, 1440, 2);
    expect(r).toBeLessThan(2);
    expect(2560 * 1440 * r * r).toBeCloseTo(LOOK.render.pixelBudget, -3);
  });
  it('never drops below 1, however large the window', () => {
    expect(pixelRatioFor(8000, 5000, 2)).toBe(1);
  });
  it('treats a missing density as 1 and a window with no size as tiny', () => {
    expect(pixelRatioFor(800, 600, 0)).toBe(1);
    expect(pixelRatioFor(0, 0, 2)).toBe(2);
  });
});
