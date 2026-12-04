import { abel, act, actor, createFight, type Action, type FightEvent, type FightState, type Vec2 } from '../../src/engine';

export function place(s: FightState, id: string, pos: Vec2): FightState {
  const next = { ...s, actors: s.actors.map((a) => (a.id === id ? { ...a, pos } : a)) };
  return id === 'abel' ? { ...next, turnStart: pos, walked: 0 } : next;
}

export function setActor(s: FightState, id: string, patch: Partial<ReturnType<typeof actor>>): FightState {
  return { ...s, actors: s.actors.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
}

/** Run actions in order, collecting every event. */
export function play(s: FightState, actions: Action[]): { state: FightState; events: FightEvent[] } {
  const events: FightEvent[] = [];
  for (const a of actions) {
    const r = act(s, a);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

/** A fight just after the first blow: rear guard dead, shell on, soldiers about to react. */
export function afterFirstKill(seed?: number): FightState {
  return play(createFight(seed), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]).state;
}

export const lines = (events: FightEvent[]): string[] =>
  events.flatMap((e) => (e.type === 'say' ? [e.line] : []));

export const strength = (s: FightState): number => abel(s).strength;
