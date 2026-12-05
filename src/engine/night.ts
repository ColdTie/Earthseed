import { NIGHT_ARENA, NIGHT_LANTERN, NIGHT_TRACK, nightActors } from '../data/night';
import { actor } from './arena';
import { abel } from './body';
import { dist, heading } from './geometry';
import { seedRng } from './rng';
import { isOver, say, setBeat, update } from './script';
import { isLit, shadeOf } from './sight';
import type { ActResult, FightEvent, FightState, Intent, Tree, Vec2 } from './types';
import { TUNING } from '../data/tuning';

/**
 * The night camp. The gem wakes Abel: a mage is coming, with the young soldier and his lantern ahead
 * of him. Abel may only walk and wait. Each turn the men walk one stop along the track toward the
 * camp. If the lantern's light is on Abel when he stops walking, or when they stop, the young soldier
 * sees him (caught). If they reach the camp without seeing him, they have arrived.
 */

const WALKERS = ['spearman', 'mage'] as const;

export const lastStop = (): number => NIGHT_TRACK.spearman.length - 1;

export function createNight(seed: number = TUNING.rng.seed): FightState {
  const actors = nightActors();
  const me = actors.find((a) => a.kind === 'abel')!;
  return {
    mission: 'night',
    arena: NIGHT_ARENA,
    actors,
    hasBranch: false,
    shellOn: false,
    turn: 1,
    turnStart: { ...me.pos },
    walked: 0,
    intents: [],
    beat: 'asleep',
    unlocked: [],
    spoken: [],
    stop: 0,
    rng: seedRng(seed),
  };
}

/** Where the men will walk next: one stop along the track each. */
function nextIntents(s: FightState): Intent[] {
  if (s.stop >= lastStop()) return [];
  return WALKERS.filter((id) => actor(s, id).state === 'up').map((id) => ({ kind: 'advance', actor: id, to: { ...NIGHT_TRACK[id][s.stop + 1]! } }));
}

/** The gem wakes Abel and tells him what is coming. Play this before his first turn. */
export function nightOpening(state: FightState): ActResult {
  const events: FightEvent[] = [];
  let s = say(state, events, 'nightWake1');
  events.push({ type: 'wake', actor: 'abel' });
  s = update(s, 'abel', (a) => ({ ...a, state: 'up' }));
  s = say(s, events, 'nightWake2');
  s = say(s, events, 'nightSense');
  s = say(s, events, 'nightHide');
  s = setBeat(s, 'hiding', events);
  events.push({ type: 'turn', turn: s.turn, fight: true });
  return { state: { ...s, intents: nextIntents(s) }, events };
}

/** Where the lantern is now, or null when nobody carries a lit one. */
export function lanternAt(s: FightState): Vec2 | null {
  const a = s.actors.find((x) => x.id === NIGHT_LANTERN);
  return a && a.state === 'up' ? a.pos : null;
}

/** Where the lantern will be once the men have walked their next stop. */
export function nextLanternAt(s: FightState): Vec2 | null {
  const i = s.intents.find((x) => x.actor === NIGHT_LANTERN);
  return i && i.kind === 'advance' ? i.to : lanternAt(s);
}

/**
 * How well a spot hides Abel. lit: the light is on it now, so he would be seen the moment he stopped
 * there. litNext: dark now, but the light will reach it when the men walk on. shade: a trunk keeps the
 * light off it, now and after their walk. dark: out of the light's reach, now and after.
 */
export type Cover = { kind: 'lit' } | { kind: 'litNext' } | { kind: 'shade'; tree: Tree } | { kind: 'dark' };

export function coverAt(s: FightState, p: Vec2): Cover {
  const now = lanternAt(s);
  if (now && isLit(s.arena, now, p)) return { kind: 'lit' };
  const next = nextLanternAt(s);
  if (next && isLit(s.arena, next, p)) return { kind: 'litNext' };
  // Name the trunk that hides him from where the light will be, or else from where it is.
  const tree = (next && shadeOf(s.arena, next, p)) || (now && shadeOf(s.arena, now, p));
  return tree && next && dist(next, p) <= TUNING.night.lanternReach ? { kind: 'shade', tree } : { kind: 'dark' };
}

/** If the lantern's light is on Abel, the young soldier sees him. */
function spot(s: FightState, events: FightEvent[]): FightState {
  if (s.beat !== 'hiding') return s;
  const light = lanternAt(s);
  const me = abel(s);
  if (!light || !isLit(s.arena, light, me.pos)) return s;
  s = update(s, NIGHT_LANTERN, (a) => ({ ...a, facing: heading(a.pos, me.pos) }));
  s = update(s, 'mage', (a) => ({ ...a, facing: heading(a.pos, me.pos) }));
  events.push({ type: 'caught', by: NIGHT_LANTERN, at: { ...me.pos } });
  s = say(s, events, 'nightCaught1');
  s = say(s, events, 'nightCaught2');
  return { ...setBeat(s, 'caught', events), intents: [] };
}

/** After Abel walks: did he stop in the light? */
export function nightAfterWalk(s: FightState, events: FightEvent[]): FightState {
  return spot(s, events);
}

/** The men walk one stop; the lantern looks around; then Abel's next turn, or the end of the approach. */
export function nightEndTurn(s: FightState, events: FightEvent[]): FightState {
  if (isOver(s)) return s;
  for (const intent of s.intents) {
    if (intent.kind !== 'advance') continue;
    const from = actor(s, intent.actor).pos;
    events.push({ type: 'walk', actor: intent.actor, from, to: intent.to });
    s = update(s, intent.actor, (a) => ({ ...a, pos: { ...intent.to }, facing: heading(from, intent.to) }));
  }
  s = { ...s, stop: Math.min(lastStop(), s.stop + 1) };
  s = spot(s, events);
  if (isOver(s)) return s;
  if (s.stop >= lastStop()) {
    s = say(s, events, 'nightArrived1');
    s = say(s, events, 'nightArrived2');
    s = say(s, events, 'nightArrived3');
    return { ...setBeat(s, 'arrived', events), intents: [] };
  }
  const me = abel(s);
  s = { ...s, turn: s.turn + 1, turnStart: { ...me.pos }, walked: 0 };
  events.push({ type: 'turn', turn: s.turn, fight: true });
  if (s.stop === lastStop() - 1) s = say(s, events, 'nightClose', true);
  return { ...s, intents: nextIntents(s) };
}
