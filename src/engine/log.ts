import { TUNING } from '../data/tuning';
import type { Encounter } from './types';

/** Joules → vael for display (1 vael = 100 kJ). Never show joules to the player. */
export function vael(joules: number): string {
  const v = joules / TUNING.energy.joulesPerVael;
  const a = Math.abs(v);
  const text = a >= 10 ? v.toFixed(0) : a >= 1 ? v.toFixed(1) : v.toFixed(2);
  return `${text} vael`;
}

/** Joules → vael as a number, for layouts and tests. */
export function toVael(joules: number): number {
  return joules / TUNING.energy.joulesPerVael;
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
