import { TUNING } from '../data/tuning';
import type { Encounter } from './types';

/** Energy for display, in vael (1 vael = 100 kJ). Joules stay internal; the math stays hidden. */
export function vael(joules: number): string {
  const v = joules / TUNING.display.joulesPerVael;
  const a = Math.abs(v);
  if (a > 0 && a < 0.01) return '<0.01 vael';
  return `${a >= 10 ? v.toFixed(0) : a >= 1 ? v.toFixed(1) : v.toFixed(2)} vael`;
}

export function log(state: Encounter, actor: string | null, text: string): void {
  state.log.push({ round: state.round, actor, text: text.charAt(0).toUpperCase() + text.slice(1) });
}

export function newId(state: Encounter, prefix: string): string {
  state.nextId += 1;
  return `${prefix}${state.nextId}`;
}

export function article(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}
