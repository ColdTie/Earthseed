import type { LineId } from '../data/dialogue';
import { TUNING } from '../data/tuning';
import type { Actor, FightEvent, FightState, Lesson } from './types';

/** Small steps every mission's story uses: lines, beats, lessons. */

export const isOver = (s: FightState): boolean =>
  s.beat === 'won' || s.beat === 'lost' || s.beat === 'caught' || s.beat === 'slept' || s.beat === 'broke';

export const walkLeft = (s: FightState): number => Math.max(0, TUNING.move.abelStep - s.walked);

export function update(s: FightState, id: string, f: (a: Actor) => Actor): FightState {
  return { ...s, actors: s.actors.map((a) => (a.id === id ? f(a) : a)) };
}

export function say(s: FightState, events: FightEvent[], line: LineId, once = false): FightState {
  if (once && s.spoken.includes(line)) return s;
  events.push({ type: 'say', line });
  return once ? { ...s, spoken: [...s.spoken, line] } : s;
}

export function unlock(s: FightState, lesson: Lesson): FightState {
  return s.unlocked.includes(lesson) ? s : { ...s, unlocked: [...s.unlocked, lesson] };
}

export function setBeat(s: FightState, beat: FightState['beat'], events: FightEvent[]): FightState {
  if (s.beat === beat) return s;
  events.push({ type: 'beat', beat });
  return { ...s, beat };
}
