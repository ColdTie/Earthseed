import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { flingArc, flingRange, liftLine, slidePath, throwArc } from '../../src/world/trajectory';

const A = { x: 0, y: 0, z: 0 };
const B = { x: 10, y: 1, z: 4 };

describe('trajectory ghosts', () => {
  it('a throw arc starts and ends on its points with a fixed point count', () => {
    const pts = throwArc(A, B, 20);
    expect(pts).toHaveLength(TUNING.ui.ghostSegments + 1);
    expect(pts[0]).toEqual(A);
    expect(pts[pts.length - 1]!.x).toBeCloseTo(B.x);
    expect(pts[pts.length - 1]!.y).toBeCloseTo(B.y);
    expect(pts[pts.length - 1]!.z).toBeCloseTo(B.z);
  });
  it('the apex rises with speed (up to a cap)', () => {
    const peak = (v: number) => Math.max(...throwArc(A, B, v).map((p) => p.y));
    expect(peak(25)).toBeGreaterThan(peak(10));
    expect(peak(1000)).toBeLessThan(8);
  });
  it('an unaimed throw flies away along its direction, farther when faster', () => {
    const slow = flingArc(A, { x: 1, y: 0 }, 8);
    const fast = flingArc(A, { x: 1, y: 0 }, 16);
    expect(slow[slow.length - 1]!.x).toBeGreaterThan(0);
    expect(fast[fast.length - 1]!.x).toBeGreaterThan(slow[slow.length - 1]!.x);
    expect(fast[fast.length - 1]!.z).toBeCloseTo(0);
    expect(flingRange(1e6)).toBe(TUNING.ui.flingMaxRange);
  });
  it('lift goes straight up; slides sit just above the ground', () => {
    expect(liftLine(A, 3)).toEqual([A, { x: 0, y: 3, z: 0 }]);
    const s = slidePath(A, B);
    expect(s[0]!.y).toBeGreaterThan(A.y);
    expect(s[1]!.x).toBe(B.x);
  });
});
