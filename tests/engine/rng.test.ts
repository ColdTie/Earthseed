import { describe, expect, it } from 'vitest';
import { int, next, roll, seedRng } from '../../src/engine/rng';
import type { RngState } from '../../src/engine/types';

function seq(state: RngState, n: number): number[] {
  const out: number[] = [];
  let s = state;
  for (let i = 0; i < n; i++) {
    const [v, ns] = next(s);
    out.push(v);
    s = ns;
  }
  return out;
}

describe('rng', () => {
  it('same seed gives the same sequence', () => {
    expect(seq(seedRng(42), 20)).toEqual(seq(seedRng(42), 20));
  });
  it('different seeds give different sequences', () => {
    expect(seq(seedRng(1), 5)).not.toEqual(seq(seedRng(2), 5));
  });
  it('floats stay in [0, 1)', () => {
    for (const v of seq(seedRng(9), 2000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it('is pure: the input state is not changed', () => {
    const s = seedRng(3);
    const copy = [...s];
    next(s);
    expect(s).toEqual(copy);
  });
  it('rolls stay within the die and hit every face', () => {
    let s = seedRng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const [r, ns] = roll(s, 20);
      s = ns;
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(20);
      seen.add(r);
    }
    expect(seen.size).toBe(20);
  });
  it('int handles a single-value range', () => {
    expect(int(seedRng(1), 4, 4)[0]).toBe(4);
  });
});
