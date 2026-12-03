/**
 * Crisis encounters: practical problems that get worse on a schedule.
 *
 * A crisis is a list of beats. Each beat happens at the start of its round (fire
 * breaks out, the wind swings, someone needs help) and is announced a round or
 * two ahead, so the player can reason about it before it lands (know before you
 * cast). The score is lives saved, then strength left.
 */
import { TUNING } from '../data/tuning';
import type { Encounter, Vec2 } from './types';
import { ignite } from './fire';
import { log } from './log';

export type BeatEffect =
  /** Fire breaks out: every dry thing within `radius` of `at` catches. */
  | { kind: 'ignite'; at: Vec2; radius: number }
  /** The wind swings to blow toward `to` (m per round). */
  | { kind: 'wind'; to: Vec2 }
  /** Someone still at home notices and starts to flee. */
  | { kind: 'flee'; villagerId: string };

export interface Beat {
  round: number;
  /** Logged when it happens. */
  text: string;
  /** Shown ahead of time. */
  forecast: string;
  effects: BeatEffect[];
}

export interface CrisisScore {
  saved: number;
  total: number;
  /** Share of the player's max energy left at the end. */
  energyLeft: number;
  /** 0 to 3: the goal met, everyone saved, and enough strength left. */
  stars: number;
}

/** Start of a round: whatever the crisis does now. */
export function runBeats(state: Encounter): void {
  for (const b of state.beats) {
    if (b.round !== state.round) continue;
    log(state, null, b.text);
    for (const e of b.effects) applyEffect(state, e);
  }
}

function applyEffect(state: Encounter, e: BeatEffect): void {
  switch (e.kind) {
    case 'ignite':
      for (const o of state.objects) {
        if (o.destroyed || o.burning || o.wornBy || o.height > 0) continue;
        if (Math.hypot(o.position.x - e.at.x, o.position.y - e.at.y) <= e.radius) ignite(state, o, null);
      }
      break;
    case 'wind':
      state.wind = { ...e.to };
      break;
    case 'flee': {
      const v = state.villagers.find((x) => x.id === e.villagerId);
      if (v && v.status === 'home') {
        v.status = 'waiting';
        v.note = 'just fled the house';
      }
      break;
    }
  }
}

/** What is coming: the next beats after this round, soonest first. */
export function upcomingBeats(state: Encounter, count: number = TUNING.crisis.forecastBeats): Beat[] {
  return state.beats.filter((b) => b.round > state.round).sort((a, b) => a.round - b.round).slice(0, count);
}

export function crisisScore(state: Encounter, playerId: string): CrisisScore {
  const total = state.villagers.length;
  const saved = state.villagers.filter((v) => v.status === 'safe').length;
  const me = state.casters.find((c) => c.id === playerId);
  const energyLeft = me && me.maxEnergy > 0 ? Math.max(0, me.energy) / me.maxEnergy : 0;
  const met = !!state.goal && saved >= state.goal.needed;
  const stars = !met ? 0 : 1 + (saved === total ? 1 : 0) + (saved === total && energyLeft >= TUNING.crisis.strengthStar ? 1 : 0);
  return { saved, total, energyLeft, stars };
}
