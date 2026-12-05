import { NIGHT_ARENA, NIGHT_LANTERN, NIGHT_MAGE, NIGHT_TRACK, nightActors } from '../data/night';
import { TUNING } from '../data/tuning';
import { actor } from './arena';
import { abel, collapsed, drainAbel } from './body';
import { dist, heading } from './geometry';
import { seedRng } from './rng';
import { isOver, say, setBeat, unlock, update } from './script';
import { isLit, shadeOf } from './sight';
import { sleepCost, sleepTurns } from './spells';
import type { ActResult, FightEvent, FightState, Intent, Tree, Vec2 } from './types';

/**
 * The night camp. The gem wakes Abel: a mage is coming, with the young soldier and his lantern ahead
 * of him. While they walk in, Abel may only walk and wait. Each turn the men walk one stop along the
 * track toward the camp. If the lantern's light is on Abel when he stops walking, or when they stop,
 * the young soldier sees him (caught).
 *
 * If they reach the fire without seeing him, the gem seizes the mage, mind to mind, and holds him for
 * a few of Abel's turns (holding). It teaches Abel the word for sleep: he puts the young soldier to
 * sleep from where he hides (slept), and may lend the gem strength to make its hold last. If the hold
 * runs out first, the mage breaks free (broke).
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
    hold: 0,
    lent: false,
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

/**
 * If the lantern's light is on Abel, the young soldier sees him. While the gem holds the mage, the
 * soldier's shout breaks its grip.
 */
function spot(s: FightState, events: FightEvent[]): FightState {
  if (s.beat !== 'hiding' && s.beat !== 'holding') return s;
  const light = lanternAt(s);
  const me = abel(s);
  if (!light || !isLit(s.arena, light, me.pos)) return s;
  const held = s.beat === 'holding';
  s = update(s, NIGHT_LANTERN, (a) => ({ ...a, facing: heading(a.pos, me.pos) }));
  events.push({ type: 'caught', by: NIGHT_LANTERN, at: { ...me.pos } });
  if (held) {
    s = say(s, events, 'heldCaught1');
    events.push({ type: 'holdBroken', target: NIGHT_MAGE });
    s = { ...s, hold: 0 };
  }
  s = update(s, NIGHT_MAGE, (a) => ({ ...a, facing: heading(a.pos, me.pos) }));
  s = say(s, events, held ? 'heldCaught2' : 'nightCaught1');
  if (!held) s = say(s, events, 'nightCaught2');
  return { ...setBeat(s, 'caught', events), intents: [] };
}

/** After Abel walks: did he stop in the light? */
export function nightAfterWalk(s: FightState, events: FightEvent[]): FightState {
  return spot(s, events);
}

/** Abel's next turn begins. */
function nextTurn(s: FightState, events: FightEvent[]): FightState {
  const me = abel(s);
  s = { ...s, turn: s.turn + 1, turnStart: { ...me.pos }, walked: 0, lent: false };
  events.push(s.beat === 'holding' ? { type: 'turn', turn: s.turn, fight: true, hold: s.hold } : { type: 'turn', turn: s.turn, fight: true });
  return s;
}

/**
 * The men have reached the fire without seeing Abel. The gem seizes the mage, says what it is, and
 * teaches Abel the word for sleep and how to lend it strength. Then Abel's first turn of the hold.
 */
function startHold(s: FightState, events: FightEvent[]): FightState {
  events.push({ type: 'hold', target: NIGHT_MAGE });
  s = { ...setBeat(s, 'holding', events), hold: TUNING.night.holdTurns, intents: [] };
  for (const line of ['holdSeize', 'holdSoldier', 'holdMage1', 'holdGem1', 'holdMage2', 'holdGem2', 'holdAbel', 'holdGem3', 'teachSleep', 'teachLend'] as const) {
    s = say(s, events, line);
  }
  s = unlock(unlock(s, 'sleep'), 'lend');
  return nextTurn(s, events);
}

/** One of Abel's turns of the hold is over. The gem's grip weakens; when it is gone, the mage is free. */
function holdEndTurn(s: FightState, events: FightEvent[]): FightState {
  s = { ...s, hold: Math.max(0, s.hold - 1) };
  if (s.hold === 0) {
    events.push({ type: 'holdBroken', target: NIGHT_MAGE });
    const me = abel(s);
    s = update(s, NIGHT_MAGE, (a) => ({ ...a, facing: heading(a.pos, me.pos) }));
    s = say(s, events, 'holdBreaks1');
    s = say(s, events, 'holdBreaks2');
    return setBeat(s, 'broke', events);
  }
  s = nextTurn(s, events);
  if (s.hold === 1) s = say(s, events, 'holdSlipping', true);
  return s;
}

/** Can Abel put `target` to sleep now: the gem has taught him, and the man is awake and in reach. */
export function canSleep(s: FightState, target: string): boolean {
  if (s.beat !== 'holding' || !s.unlocked.includes('sleep')) return false;
  const t = s.actors.find((a) => a.id === target);
  return !!t && t.kind === 'soldier' && t.state === 'up' && dist(abel(s).pos, t.pos) <= TUNING.sleep.range;
}

/** Can Abel lend the gem strength now: once a turn, while it holds the mage. */
export const canLend = (s: FightState): boolean => s.beat === 'holding' && s.unlocked.includes('lend') && !s.lent;

/**
 * The sleep spell. Abel says the word and pays for it; the young soldier sleeps till morning, or
 * only dozes for a few turns when the spell falls short. If paying for it brings Abel down, the
 * caller's check for collapse decides what happens next.
 */
export function castSleep(s: FightState, target: string, force: number, events: FightEvent[]): FightState {
  const cost = sleepCost(force);
  const me = abel(s);
  const t = actor(s, target);
  events.push({ type: 'word', word: 'sleep' });
  s = drainAbel(s, cost);
  events.push({ type: 'drain', amount: cost, reason: 'cast' });
  s = update(s, me.id, (a) => ({ ...a, facing: heading(me.pos, t.pos) }));
  const wakeIn = sleepTurns(force);
  s = update(s, target, ({ wakeIn: _, ...a }) => (wakeIn === null ? { ...a, state: 'asleep' } : { ...a, state: 'asleep', wakeIn }));
  events.push({ type: 'sleep', target, wakeIn });
  if (collapsed(s)) return s;
  s = say(s, events, wakeIn === null ? 'sleptDeep' : 'sleptDoze');
  s = say(s, events, 'goToMage');
  return setBeat(s, 'slept', events);
}

/** Abel lends the gem strength: its hold lasts one more turn. */
export function lendStrength(s: FightState, events: FightEvent[]): FightState {
  const cost = TUNING.night.lendCost;
  s = drainAbel(s, cost);
  events.push({ type: 'lend', amount: cost });
  events.push({ type: 'drain', amount: cost, reason: 'lend' });
  s = { ...s, hold: s.hold + 1, lent: true };
  return say(s, events, 'lent', true);
}

/**
 * The end of Abel's turn at night. On the approach the men walk one stop and the lantern looks
 * around; then Abel's next turn, or the gem seizes the mage when they reach the fire. While the gem
 * holds him, its hold weakens.
 */
export function nightEndTurn(s: FightState, events: FightEvent[]): FightState {
  if (isOver(s)) return s;
  if (s.beat === 'holding') return holdEndTurn(s, events);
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
    return startHold(s, events);
  }
  s = nextTurn(s, events);
  if (s.stop === lastStop() - 1) s = say(s, events, 'nightClose', true);
  return { ...s, intents: nextIntents(s) };
}
