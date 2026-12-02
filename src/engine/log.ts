import type { Encounter } from './types';

export function kj(joules: number): string {
  return `${(joules / 1000).toFixed(1)} kJ`;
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
