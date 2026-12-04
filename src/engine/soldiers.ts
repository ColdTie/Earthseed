import { TUNING } from '../data/tuning';
import { actor, clampWalk } from './arena';
import { abel, drainAbel } from './body';
import { add, dist, heading, norm, scale, sub } from './geometry';
import { next } from './rng';
import type { Actor, FightEvent, FightState, Intent, Vec2 } from './types';

/** A charge: the sergeant's first move after the pause, covering twice a normal step. */
export const isRush = (i: Intent): boolean => (i.kind === 'advance' || i.kind === 'swing') && i.rush === true;

/** What a soldier commits to for its coming turn, judged from where everyone stands now. */
export function chooseIntent(state: FightState, s: Actor): Intent {
  if (s.state === 'dazed') return { kind: 'dazed', actor: s.id };
  if (state.beat === 'intro' || state.beat === 'firstStrike') return { kind: 'threaten', actor: s.id };
  // After the first blow they hold back a turn, staring after the man who ran.
  if (state.turn < TUNING.script.rushTurn) return { kind: 'threaten', actor: s.id };
  const S = TUNING.soldier;
  // Then he charges: the move that the push lesson answers. After that, ordinary steps.
  const rush = !state.unlocked.includes('push');
  const step = rush ? S.rushStep : TUNING.move.soldierStep;
  const tag = rush ? { rush: true } : {};
  const target = abel(state).pos;
  const d = dist(s.pos, target);
  if (d <= step + S.swordReach) return { kind: 'swing', actor: s.id, at: { ...target }, ...tag };
  const dir = norm(sub(target, s.pos));
  return { kind: 'advance', actor: s.id, to: add(s.pos, scale(dir, Math.min(step, d - S.advanceStop))), ...tag };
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

const walkEvent = (actorId: string, from: Vec2, to: Vec2, run: boolean | undefined): FightEvent =>
  run ? { type: 'walk', actor: actorId, from, to, run: true } : { type: 'walk', actor: actorId, from, to };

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
    case 'flee': {
      // Straight for the edge and away: he is not coming back.
      events.push({ type: 'flee', actor: s.id, from: s.pos, to: intent.to });
      return { state: setState(moveActor(state, s.id, { ...intent.to }, heading(s.pos, intent.to)), s.id, 'fled'), events };
    }
    case 'advance': {
      const step = intent.rush ? TUNING.soldier.rushStep : TUNING.move.soldierStep;
      const to = clampWalk(state, s.id, s.pos, intent.to, step);
      if (dist(to, s.pos) > 1e-3) events.push(walkEvent(s.id, s.pos, to, intent.rush));
      return { state: moveActor(state, s.id, to, heading(to, target.pos)), events };
    }
    case 'swing': {
      const S = TUNING.soldier;
      const step = intent.rush ? S.rushStep : TUNING.move.soldierStep;
      // Step in until a pace short of the spot he aims at.
      const want = dist(s.pos, intent.at) - (S.swordReach - 0.5);
      let st = state;
      let pos = s.pos;
      if (want > 0) {
        pos = clampWalk(state, s.id, s.pos, intent.at, Math.min(want, step));
        if (dist(pos, s.pos) > 1e-3) events.push(walkEvent(s.id, s.pos, pos, intent.rush));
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
