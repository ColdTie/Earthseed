import { describe, expect, it } from 'vitest';
import { fitFrustum, narrowScale, smoothstep, viewBasis, yawForStep } from '../../src/render/camera';

const DEG = Math.PI / 180;
const corners = [-12, 12].flatMap((x) => [-8, 8].flatMap((z) => [-2.6, 3].map((y) => ({ x, y, z }))));

describe('isometric camera', () => {
  it('the basis is orthonormal and the camera looks down', () => {
    const b = viewBasis(45 * DEG, 35.264 * DEG);
    const dot = (a: typeof b.right, c: typeof b.right) => a.x * c.x + a.y * c.y + a.z * c.z;
    expect(dot(b.right, b.up)).toBeCloseTo(0);
    expect(dot(b.right, b.forward)).toBeCloseTo(0);
    expect(dot(b.up, b.forward)).toBeCloseTo(0);
    expect(dot(b.up, b.up)).toBeCloseTo(1);
    expect(b.forward.y).toBeGreaterThan(0);
    expect(b.up.y).toBeGreaterThan(0);
  });
  it.each([16 / 9, 4 / 3, 1, 9 / 19.5])('fits every tile corner at aspect %f', (aspect) => {
    for (let k = 0; k < 4; k++) {
      const yaw = yawForStep(k);
      const f = fitFrustum(corners, yaw, 35.264 * DEG, aspect, 1.05);
      expect(f.halfWidth / f.halfHeight).toBeCloseTo(aspect);
      const b = viewBasis(yaw, 35.264 * DEG);
      for (const c of corners) {
        const u = (c.x - f.target.x) * b.right.x + (c.y - f.target.y) * b.right.y + (c.z - f.target.z) * b.right.z;
        const v = (c.x - f.target.x) * b.up.x + (c.y - f.target.y) * b.up.y + (c.z - f.target.z) * b.up.z;
        expect(Math.abs(u)).toBeLessThanOrEqual(f.halfWidth + 1e-9);
        expect(Math.abs(v)).toBeLessThanOrEqual(f.halfHeight + 1e-9);
      }
    }
  });
  it('a narrow window starts zoomed out enough to show the whole tile; a wide one keeps the closer start', () => {
    // Width limits the fit: no spare width, so the start zoom of 1.12 is undone.
    expect(1.12 * narrowScale(1, 1.12)).toBeCloseTo(1);
    // Plenty of spare width: the start zoom stands.
    expect(narrowScale(1.5, 1.12)).toBe(1);
    // In between, it crops no more than the spare width allows.
    expect(1.12 * narrowScale(1.05, 1.12)).toBeCloseTo(1.05);
    const wide = fitFrustum(corners, yawForStep(0), 35.264 * DEG, 16 / 9, 1.05);
    const tall = fitFrustum(corners, yawForStep(0), 35.264 * DEG, 0.6, 1.05);
    expect(wide.spareWidth).toBeGreaterThan(1);
    expect(tall.spareWidth).toBeCloseTo(1);
  });

  it('rotation steps land on 45° + k·90°', () => {
    expect(yawForStep(0)).toBeCloseTo(45 * DEG);
    expect(yawForStep(1)).toBeCloseTo(135 * DEG);
    expect(yawForStep(-1)).toBeCloseTo(-45 * DEG);
    expect(yawForStep(4) - yawForStep(0)).toBeCloseTo(2 * Math.PI);
  });
  it('easing starts at 0, ends at 1 and clamps', () => {
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(0.5)).toBeCloseTo(0.5);
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(2)).toBe(1);
  });
});
