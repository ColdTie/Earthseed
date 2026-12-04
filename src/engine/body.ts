import { TUNING } from '../data/tuning';
import type { Actor, FightState } from './types';

/** Raw physics effort squeezed onto the body: physics still sets the order, but costs land in a felt range. */
export function bodyCost(raw: number): number {
  const B = TUNING.body;
  if (raw <= 0) return 0;
  return B.bodyAnchor * Math.pow(raw / B.rawAnchor, B.exponent);
}

/** Kinetic energy to launch `massKg` at `speed`, plus an untrained caster's waste. */
export function launchRaw(massKg: number, speed: number): number {
  return 0.5 * massKg * speed * speed * TUNING.body.waste;
}

export function abel(state: FightState): Actor {
  const a = state.actors.find((x) => x.kind === 'abel');
  if (!a) throw new Error('no Abel');
  return a;
}

/** Joules as a share of Abel's whole strength. */
export function shareOfBody(state: FightState, joules: number): number {
  return joules / abel(state).maxStrength;
}

/** Abel's remaining strength as a share of his whole. */
export function strengthShare(state: FightState): number {
  const a = abel(state);
  return a.strength / a.maxStrength;
}

/** Take `joules` from Abel (never below zero). Returns the new actor list. */
export function drainAbel(state: FightState, joules: number): FightState {
  return {
    ...state,
    actors: state.actors.map((a) => (a.kind === 'abel' ? { ...a, strength: Math.max(0, a.strength - joules) } : a)),
  };
}

export function collapsed(state: FightState): boolean {
  return abel(state).strength <= 0;
}
