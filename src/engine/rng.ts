import type { RngState } from './types';

/** Build an sfc32 state from a numeric seed (splitmix32 expansion). */
export function seedRng(seed: number): RngState {
  let s = seed >>> 0;
  const split = (): number => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
  const state: RngState = [split(), split(), split(), split()];
  // Warm up so nearby seeds diverge.
  let st = state;
  for (let i = 0; i < 12; i++) st = next(st)[1];
  return st;
}

/** Next float in [0, 1) and the new state. Pure. */
export function next(state: RngState): [number, RngState] {
  let [a, b, c, d] = state;
  const t = (((a + b) >>> 0) + d) >>> 0;
  d = (d + 1) >>> 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) >>> 0;
  c = ((c << 21) | (c >>> 11)) >>> 0;
  c = (c + t) >>> 0;
  return [t / 4294967296, [a >>> 0, b >>> 0, c, d]];
}

/** Integer in [min, max] inclusive. */
export function int(state: RngState, min: number, max: number): [number, RngState] {
  const [f, s] = next(state);
  return [min + Math.floor(f * (max - min + 1)), s];
}

/** Roll one die with `sides` faces (1..sides). */
export function roll(state: RngState, sides: number): [number, RngState] {
  return int(state, 1, sides);
}
