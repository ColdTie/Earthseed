import { TUNING } from '../data/tuning';
import { actor, clampWalk } from './arena';
import { abel, drainAbel } from './body';
import { add, dist, heading, norm, scale, sub } from './geometry';
import { next } from './rng';
import type { Actor, FightEvent, FightState, Intent } from './types';

/** What a soldier commits to for its coming turn, judged from where everyone stands now. */
export function chooseIntent(state: FightState, s: Actor): Intent {
  if (s.state === 'dazed') return { kind: 'dazed', actor: s.id };
  if (state.beat === 'intro' || state.beat === 'firstStrike') return { kind: 'threaten', actor: s.id };
  const S = TUNING.soldier;
  const target = abel(state).pos;
  const d = dist(s.pos, target);
  if (d <= TUNING.move.soldierStep + S.swordReach) return { kind: 'swing', actor: s.id, at: { ...target } };
  const dir = norm(sub(target, s.pos));
  return { kind: 'advance', actor: s.id, to: add(s.pos, scale(dir, Math.min(TUNING.move.soldierStep, d - S.advanceStop))) };
}

export function chooseIntents(state: FightState): Intent[] {
  return state.actors.filter((a) => a.kind === 'soldier' && (a.state === 'up' || a.state === 'dazed')).map((s) => chooseIntent(state, s));
}

function moveActor(state: FightState, id: string, to: { x: number; y: number }, facing?: number): FightState {
  return {
    ...state,
    actors: state.actors.map((a) => (a.id === id ? { ...a, pos: to, facing: facing ?? a.facing } : a)),
  };
}

function setState(state: FightState, id: string, st: Actor['state']): FightState {
  return { ...state, actors: state.actors.map((a) => (a.id === id ? { ...a, state: st } : a)) };
}

/** Carry out one soldier's committed intent. A soldier that is no longer fit to act does nothing. */
export function runIntent(state: FightState, intent: Intent): { state: FightState; events: FightEvent[] } {
  const s = actor(state, intent.actor);
  const events: FightEvent[] = [];
  if (s.state === 'dazed') {
    // He lies there, then spends a turn getting back up.
    const stun = s.stun - 1;
    const st = { ...state, actors: state.actors.map((a) => (a.id === s.id ? { ...a, stun: Math.max(0, stun) } : a)) };
    return { state: stun <= 0 ? setState(st, s.id, 'up') : st, events };
  }
  if (s.state !== 'up') return { state, events };
  const target = abel(state);
  switch (intent.kind) {
    case 'threaten':
    case 'dazed':
      return { state: moveActor(state, s.id, s.pos, heading(s.pos, target.pos)), events };
    case 'advance': {
      const to = clampWalk(state, s.id, s.pos, intent.to, TUNING.move.soldierStep);
      if (dist(to, s.pos) > 1e-3) events.push({ type: 'walk', actor: s.id, from: s.pos, to });
      return { state: moveActor(state, s.id, to, heading(to, target.pos)), events };
    }
    case 'swing': {
      const S = TUNING.soldier;
      // Step in until a pace short of the spot he aims at.
      const want = dist(s.pos, intent.at) - (S.swordReach - 0.5);
      let st = state;
      let pos = s.pos;
      if (want > 0) {
        pos = clampWalk(state, s.id, s.pos, intent.at, Math.min(want, TUNING.move.soldierStep));
        if (dist(pos, s.pos) > 1e-3) events.push({ type: 'walk', actor: s.id, from: s.pos, to: pos });
      }
      st = moveActor(st, s.id, pos, heading(pos, intent.at));
      const inReach = dist(pos, intent.at) <= S.swordReach + 0.1;
      const hit = inReach && dist(target.pos, intent.at) <= S.swingZone;
      let harm = 0;
      if (hit) {
        const [r, rng] = next(st.rng);
        harm = S.swingHarm * (S.harmRollMin + (S.harmRollMax - S.harmRollMin) * r);
        st = drainAbel({ ...st, rng }, harm);
      }
      events.push({ type: 'swing', actor: s.id, at: intent.at, hit, harm });
      if (hit) events.push({ type: 'drain', amount: harm, reason: 'harm' });
      return { state: st, events };
    }
  }
}
