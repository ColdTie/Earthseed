import type { LineId } from '../data/dialogue';
import { RIVERBANK_ARENA, RIVERBANK_RUNNER, riverbankActors } from '../data/riverbank';
import { TUNING } from '../data/tuning';
import { actor, clampWalk, fighting } from './arena';
import { abel, collapsed, drainAbel, strengthShare } from './body';
import { dist, heading } from './geometry';
import { seedRng } from './rng';
import { pushCost, tracePush } from './shove';
import { canLend, canSleep, castSleep, createNight, lendStrength, nightAfterWalk, nightEndTurn, nightOpening } from './night';
import { isOver, say, setBeat, unlock, update, walkLeft } from './script';
import { chooseIntents, isRush, runIntent } from './soldiers';
import type { Action, ActResult, Actor, FightEvent, FightState, Intent, MissionId, ShoveOutcome, Vec2 } from './types';

export { isOver, walkLeft } from './script';

export function createFight(seed: number = TUNING.rng.seed): FightState {
  const actors = riverbankActors();
  const a = actors.find((x) => x.kind === 'abel')!;
  const state: FightState = {
    mission: 'riverbank',
    arena: RIVERBANK_ARENA,
    actors,
    hasBranch: false,
    shellOn: false,
    turn: 1,
    turnStart: { ...a.pos },
    walked: 0,
    intents: [],
    beat: 'intro',
    unlocked: [],
    spoken: [],
    stop: 0,
    hold: 0,
    lent: false,
    rng: seedRng(seed),
  };
  return { ...state, intents: chooseIntents(state) };
}

/** A fresh start of a mission. */
export function createMission(mission: MissionId, seed?: number): FightState {
  return mission === 'night' ? createNight(seed) : createFight(seed);
}

/** Lines that open the riverbank, before the first click. */
export const OPENING_LINES: LineId[] = ['intro1', 'intro2', 'introBranch'];

/** What plays before Abel's first move: the riverbank's opening lines, or the gem waking him at night. */
export function opening(s: FightState): ActResult {
  if (s.mission === 'night') return nightOpening(s);
  return { state: s, events: OPENING_LINES.map((line) => ({ type: 'say', line })) };
}

// ---------- what can be done ----------

export interface StrikePlan {
  /** Where Abel must walk to first (his own spot if already in reach). */
  approach: Vec2;
  walk: number;
}

/** How Abel would reach a soldier for a strike, or null if he can't this turn. */
export function planStrike(s: FightState, targetId: string): StrikePlan | null {
  if (!s.hasBranch || isOver(s)) return null;
  const t = s.actors.find((x) => x.id === targetId);
  if (!t || !fighting(t)) return null;
  const me = abel(s);
  const reach = TUNING.branch.reach;
  const d = dist(me.pos, t.pos);
  if (d <= reach) return { approach: { ...me.pos }, walk: 0 };
  // Try the straight approach first, then other sides of the target, and take the shortest clear walk.
  const stand = reach - 0.15;
  const toward = Math.atan2(me.pos.y - t.pos.y, me.pos.x - t.pos.x);
  let best: StrikePlan | null = null;
  for (let k = 0; k < 16; k++) {
    const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    const spot = { x: t.pos.x + Math.cos(toward + off) * stand, y: t.pos.y + Math.sin(toward + off) * stand };
    const need = dist(me.pos, spot);
    if (need > walkLeft(s) + 1e-9 || (best && need >= best.walk)) continue;
    const to = clampWalk(s, me.id, me.pos, spot, need);
    if (dist(to, spot) > 0.05 || dist(to, t.pos) > reach + 1e-6) continue;
    best = { approach: to, walk: dist(me.pos, to) };
  }
  return best;
}

export const canPickUp = (s: FightState): boolean =>
  !s.hasBranch && !isOver(s) && s.arena.branchPos !== null && dist(abel(s).pos, s.arena.branchPos) <= walkLeft(s) + 0.8;

export function canPush(s: FightState, targetId: string): boolean {
  if (!s.unlocked.includes('push') || isOver(s)) return false;
  const t = s.actors.find((x) => x.id === targetId);
  return !!t && fighting(t) && dist(abel(s).pos, t.pos) <= TUNING.push.range;
}

export const canRelease = (s: FightState): boolean => s.shellOn && s.unlocked.includes('release') && !isOver(s);

export function canAct(s: FightState, a: Action): boolean {
  // Nothing before Abel is awake.
  if (isOver(s) || s.beat === 'asleep') return false;
  switch (a.kind) {
    case 'pickUp':
      return canPickUp(s);
    case 'walk':
      return walkLeft(s) > 0.05;
    case 'strike':
      return planStrike(s, a.target) !== null;
    case 'release':
      return canRelease(s);
    case 'push':
      return canPush(s, a.target);
    case 'sleep':
      return canSleep(s, a.target);
    case 'lend':
      return canLend(s);
    case 'wait':
      return true;
  }
}

// ---------- helpers ----------

function walkAbel(s: FightState, to: Vec2, events: FightEvent[]): FightState {
  const me = abel(s);
  const d = dist(me.pos, to);
  if (d < 1e-3) return s;
  events.push({ type: 'walk', actor: me.id, from: me.pos, to });
  return { ...update(s, me.id, (a) => ({ ...a, pos: to, facing: heading(me.pos, to) })), walked: s.walked + d };
}

function teachPush(s: FightState, events: FightEvent[]): FightState {
  if (s.unlocked.includes('push')) return s;
  s = say(s, events, 'gemPush1');
  s = say(s, events, 'gemPush2');
  return unlock(s, 'push');
}

/**
 * Right after the first blow the ward gives Abel away: the young soldier takes him for a Rider
 * and runs, and the others only turn on him.
 */
function reactToFirstBlow(s: FightState, killed: string): Intent[] {
  return s.intents
    .filter((i) => i.actor !== killed)
    .map((i): Intent => (i.actor === RIVERBANK_RUNNER.id ? { kind: 'flee', actor: i.actor, to: { ...RIVERBANK_RUNNER.exit } } : { kind: 'threaten', actor: i.actor }));
}

/** Check for the end of the fight after anything changes. */
function settle(s: FightState, events: FightEvent[]): FightState {
  if (isOver(s)) return s;
  if (collapsed(s)) {
    s = setBeat(s, 'lost', events);
    return say(s, events, 'lost');
  }
  if (s.beat === 'fight' && !s.actors.some(fighting)) {
    s = setBeat(s, 'won', events);
    s = say(s, events, 'won1');
    return say(s, events, 'won2');
  }
  return s;
}

// ---------- turn flow ----------

/** The soldiers' turn, then the start of Abel's next turn. */
function endTurn(s: FightState, events: FightEvent[]): FightState {
  if (isOver(s)) return s;
  if (s.mission === 'night') return nightEndTurn(s, events);
  for (const intent of s.intents) {
    if (intent.kind === 'flee') s = say(s, events, 'riderSeen', true);
    const r = runIntent(s, intent);
    s = r.state;
    events.push(...r.events);
    if (intent.kind === 'flee') {
      s = say(s, events, 'runnerGone', true);
      s = say(s, events, 'sergeantCalls', true);
    }
    s = settle(s, events);
    if (isOver(s)) return s;
  }
  return startTurn(s, events);
}

function startTurn(s: FightState, events: FightEvent[]): FightState {
  const me = abel(s);
  s = { ...s, turn: s.turn + 1, turnStart: { ...me.pos }, walked: 0 };
  events.push({ type: 'turn', turn: s.turn, fight: s.beat === 'fight' });
  if (s.shellOn) {
    s = drainAbel(s, TUNING.branch.shellUpkeep);
    events.push({ type: 'drain', amount: TUNING.branch.shellUpkeep, reason: 'shell' });
    s = settle(s, events);
    if (isOver(s)) return s;
  }
  const intents = chooseIntents(s);
  if (s.beat === 'fight') {
    if (!s.unlocked.includes('release') && s.shellOn) {
      s = say(s, events, 'gemRelease1');
      s = say(s, events, 'gemRelease2');
      s = unlock(s, 'release');
    }
    if (!s.unlocked.includes('push') && intents.some(isRush)) {
      // The sergeant is about to charge: the gem answers with the push, so Abel can try it at once.
      s = say(s, events, 'rushCall');
      s = teachPush(s, events);
    }
    if (s.shellOn && s.unlocked.includes('release') && strengthShare(s) < TUNING.script.shellWarnShare) {
      s = say(s, events, 'shellLow', true);
    } else if (strengthShare(s) < TUNING.body.lowShare) {
      s = say(s, events, 'low', true);
    }
  }
  return { ...s, intents };
}

// ---------- acting ----------

/** Apply one of Abel's actions. Throws if the action is not allowed now (the UI only offers allowed ones). */
export function act(state: FightState, action: Action): ActResult {
  if (!canAct(state, action)) throw new Error(`not allowed: ${JSON.stringify(action)}`);
  const events: FightEvent[] = [];
  let s = state;
  switch (action.kind) {
    case 'pickUp': {
      const me = abel(s);
      const branch = s.arena.branchPos!;
      const to = clampWalk(s, me.id, me.pos, branch, Math.min(walkLeft(s), Math.max(0, dist(me.pos, branch) - 0.35)));
      s = walkAbel(s, to, events);
      s = { ...s, hasBranch: true };
      events.push({ type: 'pickUp' });
      s = say(s, events, 'pickedUp');
      if (s.beat === 'intro') s = setBeat(s, 'firstStrike', events);
      return { state: s, events };
    }
    case 'walk': {
      const me = abel(s);
      const to = clampWalk(s, me.id, me.pos, action.to, walkLeft(s));
      s = walkAbel(s, to, events);
      if (s.mission === 'night') s = nightAfterWalk(s, events);
      return { state: s, events };
    }
    case 'release': {
      s = { ...s, shellOn: false };
      events.push({ type: 'word', word: 'release' });
      events.push({ type: 'shellReleased' });
      s = say(s, events, 'released', true);
      return { state: s, events };
    }
    case 'wait': {
      s = endTurn(s, events);
      return { state: s, events };
    }
    case 'sleep': {
      s = castSleep(s, action.target, action.force, events);
      s = settle(s, events);
      return { state: s, events };
    }
    case 'lend': {
      s = lendStrength(s, events);
      s = settle(s, events);
      return { state: s, events };
    }
    case 'strike': {
      const plan = planStrike(s, action.target)!;
      s = walkAbel(s, plan.approach, events);
      const me = abel(s);
      const target = actor(s, action.target);
      s = update(s, me.id, (a) => ({ ...a, facing: heading(me.pos, target.pos) }));
      let result: Actor['state'];
      if (s.beat === 'firstStrike') {
        // The magic tears loose on its own: a ward wraps the branch and the blow kills.
        events.push({ type: 'shellForms' });
        s = drainAbel(s, TUNING.branch.shellFormCost);
        events.push({ type: 'drain', amount: TUNING.branch.shellFormCost, reason: 'cast' });
        s = { ...s, shellOn: true };
        result = 'dead';
        s = update(s, target.id, (a) => ({ ...a, state: 'dead', strength: 0 }));
        events.push({ type: 'strike', actor: me.id, target: target.id, shelled: true, result });
        s = say(s, events, 'shellForms');
        s = say(s, events, 'firstKill');
        s = setBeat(s, 'fight', events);
        s = { ...s, intents: reactToFirstBlow(s, target.id) };
      } else {
        s = drainAbel(s, TUNING.branch.swingCost);
        events.push({ type: 'drain', amount: TUNING.branch.swingCost, reason: 'strike' });
        const hits = s.shellOn ? TUNING.branch.shelledHits : TUNING.branch.bareHits;
        const left = target.state === 'dazed' ? 0 : Math.max(0, target.strength - hits);
        result = left <= 0 ? 'out' : target.state;
        s = update(s, target.id, (a) => ({ ...a, strength: left, state: result }));
        events.push({ type: 'strike', actor: me.id, target: target.id, shelled: s.shellOn, result });
      }
      s = settle(s, events);
      s = endTurn(s, events);
      return { state: s, events };
    }
    case 'push': {
      const me = abel(s);
      const target = actor(s, action.target);
      const cost = pushCost(target.massKg, action.force);
      events.push({ type: 'word', word: 'push' });
      s = drainAbel(s, cost);
      events.push({ type: 'drain', amount: cost, reason: 'cast' });
      s = update(s, me.id, (a) => ({ ...a, facing: heading(me.pos, target.pos) }));
      const tr = tracePush(s, target.id, action.force);
      s = applyShove(s, target.id, tr.to, tr.outcome, tr.knockout, tr.other);
      const shove = { type: 'push' as const, target: target.id, from: tr.from, to: tr.to, outcome: tr.outcome, knockout: tr.knockout };
      events.push(tr.other === undefined ? shove : { ...shove, other: tr.other });
      s = say(s, events, 'firstPush', true);
      s = settle(s, events);
      s = endTurn(s, events);
      return { state: s, events };
    }
  }
}

function daze(s: FightState, id: string): FightState {
  const a = actor(s, id);
  if (a.kind !== 'soldier') return s;
  // A dazed man knocked down again stays down for good.
  if (a.state === 'dazed') return update(s, id, (x) => ({ ...x, state: 'out', strength: 0 }));
  if (a.state !== 'up') return s;
  return { ...update(s, id, (x) => ({ ...x, state: 'dazed', stun: TUNING.soldier.dazedTurns })), intents: s.intents.map((i): Intent => (i.actor === id ? { kind: 'dazed', actor: id } : i)) };
}

function knockOut(s: FightState, id: string): FightState {
  return actor(s, id).kind === 'soldier' ? update(s, id, (x) => ({ ...x, state: 'out', strength: 0 })) : s;
}

/** Set a shoved man down. A hard enough blast knocks him out cold wherever he lands. */
function applyShove(s: FightState, id: string, to: Vec2, outcome: ShoveOutcome, knockout: boolean, other?: string): FightState {
  const me = abel(s);
  s = update(s, id, (a) => ({ ...a, pos: to, facing: heading(to, me.pos) }));
  switch (outcome) {
    case 'moved':
      return knockout ? knockOut(s, id) : s;
    case 'knockedDown':
    case 'tree':
      return knockout ? knockOut(s, id) : daze(s, id);
    case 'collide':
      s = knockout ? knockOut(s, id) : daze(s, id);
      return other ? daze(s, other) : s;
    case 'river':
      return update(s, id, (a) => ({ ...a, state: 'swept', strength: 0 }));
    case 'edge':
      return update(s, id, (a) => ({ ...a, state: 'fell', strength: 0 }));
  }
}

/** Where Abel could walk to on a click, clipped to what he can reach. */
export function walkTarget(s: FightState, to: Vec2): Vec2 {
  const me = abel(s);
  return clampWalk(s, me.id, me.pos, to, walkLeft(s));
}

