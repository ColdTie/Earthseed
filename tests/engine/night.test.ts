import { describe, expect, it } from 'vitest';
import {
  abel,
  act,
  actor,
  canAct,
  coverAt,
  createMission,
  dist,
  isLit,
  isOver,
  lanternAt,
  lastStop,
  opening,
  previewAction,
  sleepCost,
  type Action,
  type FightEvent,
  type FightState,
} from '../../src/engine';
import { NIGHT_CAMP, NIGHT_LANTERN, NIGHT_MAGE, NIGHT_TRACK } from '../../src/data/night';
import { NIGHT_ROUTES } from '../../src/data/routes';
import { TUNING } from '../../src/data/tuning';
import { lines, play, setActor } from './helpers';

/** The night, just after the gem has woken Abel. */
function awake(): { state: FightState; events: FightEvent[] } {
  return opening(createMission('night'));
}

const FAMILY = ['father', 'mother', 'sister'];
const WAIT: Action = { kind: 'wait' };

describe('the night camp: waking', () => {
  it('starts with everyone asleep and nothing Abel can do', () => {
    const s = createMission('night');
    expect(s.mission).toBe('night');
    expect(s.beat).toBe('asleep');
    expect(abel(s).state).toBe('asleep');
    for (const id of FAMILY) expect(actor(s, id).state).toBe('asleep');
    expect(canAct(s, WAIT)).toBe(false);
    expect(canAct(s, { kind: 'walk', to: { x: 3, y: -2 } })).toBe(false);
  });

  it('the gem wakes him, tells him what is coming and to hide', () => {
    const { state, events } = awake();
    expect(lines(events)).toEqual(['nightWake1', 'nightWake2', 'nightSense', 'nightHide']);
    const wake = events.findIndex((e) => e.type === 'wake');
    expect(wake).toBeGreaterThan(0);
    expect(abel(state).state).toBe('up');
    expect(state.beat).toBe('hiding');
    expect(state.turn).toBe(1);
    // The family sleeps on.
    for (const id of FAMILY) expect(actor(state, id).state).toBe('asleep');
  });

  it('the men start at the head of the track and each will walk one stop', () => {
    const s = awake().state;
    expect(actor(s, 'spearman').pos).toEqual(NIGHT_TRACK.spearman[0]);
    expect(actor(s, 'mage').pos).toEqual(NIGHT_TRACK.mage[0]);
    expect(s.intents).toEqual([
      { kind: 'advance', actor: 'spearman', to: NIGHT_TRACK.spearman[1] },
      { kind: 'advance', actor: 'mage', to: NIGHT_TRACK.mage[1] },
    ]);
    expect(lanternAt(s)).toEqual(NIGHT_TRACK.spearman[0]);
  });

  it('allows only walking and waiting: no branch, no strike, no magic', () => {
    let s = awake().state;
    // Even right beside the young soldier.
    s = { ...s, actors: s.actors.map((a) => (a.id === 'abel' ? { ...a, pos: { x: -6.4, y: 0.4 } } : a)) };
    expect(canAct(s, { kind: 'pickUp' })).toBe(false);
    expect(canAct(s, { kind: 'strike', target: 'spearman' })).toBe(false);
    expect(canAct(s, { kind: 'push', target: 'spearman', force: 0.5 })).toBe(false);
    expect(canAct(s, { kind: 'push', target: 'mage', force: 0.5 })).toBe(false);
    expect(canAct(s, { kind: 'release' })).toBe(false);
    expect(canAct(s, WAIT)).toBe(true);
    expect(canAct(s, { kind: 'walk', to: { x: -6, y: -2 } })).toBe(true);
  });
});

describe('the night camp: the approach', () => {
  it('each wait moves the men one stop along the track', () => {
    let s = awake().state;
    for (let stop = 1; stop <= 2; stop++) {
      const r = act(s, WAIT);
      s = r.state;
      expect(s.stop).toBe(stop);
      expect(s.turn).toBe(stop + 1);
      expect(actor(s, 'spearman').pos).toEqual(NIGHT_TRACK.spearman[stop]);
      expect(actor(s, 'mage').pos).toEqual(NIGHT_TRACK.mage[stop]);
      expect(r.events.filter((e) => e.type === 'walk').map((e) => (e.type === 'walk' ? e.actor : ''))).toEqual(['spearman', 'mage']);
      expect(s.intents.map((i) => (i.kind === 'advance' ? i.to : null))).toEqual([NIGHT_TRACK.spearman[stop + 1], NIGHT_TRACK.mage[stop + 1]]);
    }
  });

  it('walking does not end his turn', () => {
    const s0 = awake().state;
    const s = act(s0, { kind: 'walk', to: { x: 3.0, y: -2.6 } }).state;
    expect(s.turn).toBe(1);
    expect(s.stop).toBe(0);
    expect(actor(s, 'spearman').pos).toEqual(actor(s0, 'spearman').pos);
    expect(canAct(s, WAIT)).toBe(true);
  });

  it('cannot walk through the fire or a sleeper', () => {
    const s = awake().state;
    const fire = NIGHT_CAMP.fire;
    const me = abel(act(s, { kind: 'walk', to: fire }).state);
    expect(dist(me.pos, fire)).toBeGreaterThan(0.9);
    const sister = actor(s, 'sister').pos;
    const me2 = abel(act(s, { kind: 'walk', to: sister }).state);
    expect(dist(me2.pos, sister)).toBeGreaterThan(0.9);
  });

  it('staying by the fire, the lantern finds him when they walk into the camp', () => {
    const { state, events } = play(awake().state, NIGHT_ROUTES.caught);
    expect(state.beat).toBe('caught');
    expect(isOver(state)).toBe(true);
    expect(state.stop).toBe(3);
    const caught = events.find((e) => e.type === 'caught');
    expect(caught).toEqual({ type: 'caught', by: NIGHT_LANTERN, at: abel(state).pos });
    expect(lines(events).slice(-2)).toEqual(['nightCaught1', 'nightCaught2']);
    expect(state.intents).toEqual([]);
    // Both men turn to face him.
    for (const id of ['spearman', 'mage']) {
      const a = actor(state, id);
      const want = Math.atan2(abel(state).pos.y - a.pos.y, abel(state).pos.x - a.pos.x);
      expect(a.facing).toBeCloseTo(want);
    }
    expect(canAct(state, WAIT)).toBe(false);
  });

  it('walking into the light, he is seen at once', () => {
    let s = play(awake().state, [WAIT, WAIT]).state;
    const into = { x: 1.2, y: -0.4 };
    expect(coverAt(s, into).kind).toBe('lit');
    const r = act(s, { kind: 'walk', to: into });
    s = r.state;
    expect(s.beat).toBe('caught');
    expect(r.events.map((e) => e.type)).toEqual(['walk', 'caught', 'say', 'say', 'beat']);
    // The men had not moved.
    expect(s.stop).toBe(2);
  });

  it('hidden in the hollow behind the old oak, they walk into the camp without seeing him', () => {
    const { state, events } = play(awake().state, NIGHT_ROUTES.hidden);
    expect(state.beat).toBe('holding');
    expect(isOver(state)).toBe(false);
    expect(state.stop).toBe(lastStop());
    expect(events.some((e) => e.type === 'caught')).toBe(false);
    expect(lines(events)).toContain('nightClose');
    expect(lines(events)).toContain('nightArrived3');
    expect(actor(state, 'spearman').pos).toEqual(NIGHT_TRACK.spearman[lastStop()]);
    expect(isLit(state.arena, lanternAt(state)!, abel(state).pos)).toBe(false);
    for (const id of FAMILY) expect(actor(state, id).state).toBe('asleep');
  });

  it('every route uses all its steps, each one allowed', () => {
    for (const [name, steps] of Object.entries(NIGHT_ROUTES)) {
      let s = awake().state;
      for (const a of steps) {
        expect(canAct(s, a), `${name}: ${JSON.stringify(a)} on turn ${s.turn}`).toBe(true);
        s = act(s, a).state;
      }
      // Hiding alone only gets him as far as the hold; every other route ends the night so far.
      expect(isOver(s), name).toBe(name !== 'hidden');
    }
  });

  it('the gem warns him once, the turn before they reach the camp', () => {
    const { events } = play(awake().state, NIGHT_ROUTES.hidden);
    expect(lines(events).filter((l) => l === 'nightClose')).toHaveLength(1);
  });

  it('plays the same way every time', () => {
    const a = play(awake().state, NIGHT_ROUTES.hidden);
    const b = play(awake().state, NIGHT_ROUTES.hidden);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});

describe('the night camp: reading cover', () => {
  it('his bedroll is dark at first, then the light will reach it', () => {
    let s = awake().state;
    expect(coverAt(s, abel(s).pos).kind).toBe('dark');
    s = play(s, [WAIT, WAIT]).state;
    expect(coverAt(s, abel(s).pos).kind).toBe('litNext');
  });

  it('names the trunk that hides a spot', () => {
    const s = play(awake().state, [WAIT, WAIT]).state;
    const c = coverAt(s, { x: 1.2, y: -4.0 });
    expect(c.kind).toBe('shade');
    expect(c.kind === 'shade' && c.tree.id).toBe('oakHollow');
  });

  it('the ground beside the lantern is lit', () => {
    const s = awake().state;
    const at = lanternAt(s)!;
    expect(coverAt(s, { x: at.x + 1, y: at.y - 1 }).kind).toBe('lit');
  });
});

/** The night just as the gem seizes the mage: Abel hidden in the hollow behind the old oak. */
function holding(): { state: FightState; events: FightEvent[] } {
  return play(awake().state, NIGHT_ROUTES.hidden);
}

const LEND: Action = { kind: 'lend' };
const sleep = (force: number): Action => ({ kind: 'sleep', target: NIGHT_LANTERN, force });

describe('the night camp: the gem holds the mage', () => {
  it('seizes him when they reach the fire, says what it is, and teaches the word for sleep', () => {
    const { state, events } = holding();
    const said = lines(events);
    const from = said.indexOf('nightArrived3');
    expect(said.slice(from)).toEqual([
      'nightArrived3',
      'holdSeize',
      'holdSoldier',
      'holdMage1',
      'holdGem1',
      'holdMage2',
      'holdGem2',
      'holdAbel',
      'holdGem3',
      'teachSleep',
      'teachLend',
    ]);
    const hold = events.findIndex((e) => e.type === 'hold');
    expect(events[hold]).toEqual({ type: 'hold', target: NIGHT_MAGE });
    expect(hold).toBeLessThan(events.findIndex((e) => e.type === 'say' && e.line === 'holdSeize'));
    expect(state.hold).toBe(TUNING.night.holdTurns);
    expect(state.unlocked).toEqual(expect.arrayContaining(['sleep', 'lend']));
    expect(state.intents).toEqual([]);
    // A new turn begins, and the turn bar can say how long the hold lasts.
    expect(events.at(-1)).toEqual({ type: 'turn', turn: state.turn, fight: true, hold: TUNING.night.holdTurns });
    expect(state.turn).toBe(5);
    expect(state.walked).toBe(0);
  });

  it('each turn weakens the hold; the gem warns once when one turn is left', () => {
    let s = holding().state;
    let r = act(s, WAIT);
    s = r.state;
    expect(s.hold).toBe(TUNING.night.holdTurns - 1);
    expect(s.beat).toBe('holding');
    expect(lines(r.events)).not.toContain('holdSlipping');
    r = act(s, WAIT);
    s = r.state;
    expect(s.hold).toBe(1);
    expect(lines(r.events)).toEqual(['holdSlipping']);
    // The men stay where they are.
    expect(actor(s, NIGHT_LANTERN).pos).toEqual(NIGHT_TRACK.spearman[lastStop()]);
    expect(actor(s, NIGHT_MAGE).pos).toEqual(NIGHT_TRACK.mage[lastStop()]);
  });

  it('when the hold runs out, the mage breaks free and turns toward Abel', () => {
    const { state, events } = play(holding().state, [WAIT, WAIT, WAIT]);
    expect(state.beat).toBe('broke');
    expect(isOver(state)).toBe(true);
    expect(state.hold).toBe(0);
    expect(events).toContainEqual({ type: 'holdBroken', target: NIGHT_MAGE });
    expect(lines(events).slice(-2)).toEqual(['holdBreaks1', 'holdBreaks2']);
    const mage = actor(state, NIGHT_MAGE);
    const me = abel(state).pos;
    expect(mage.facing).toBeCloseTo(Math.atan2(me.y - mage.pos.y, me.x - mage.pos.x));
    expect(actor(state, NIGHT_LANTERN).state).toBe('up');
    expect(canAct(state, WAIT)).toBe(false);
  });

  it('lending the gem strength holds him one more turn, once a turn', () => {
    const s0 = holding().state;
    expect(canAct(s0, LEND)).toBe(true);
    const r = act(s0, LEND);
    const s = r.state;
    expect(s.hold).toBe(s0.hold + 1);
    expect(abel(s).strength).toBe(abel(s0).strength - TUNING.night.lendCost);
    expect(r.events).toEqual([
      { type: 'lend', amount: TUNING.night.lendCost },
      { type: 'drain', amount: TUNING.night.lendCost, reason: 'lend' },
      { type: 'say', line: 'lent' },
    ]);
    // It does not end his turn, and he cannot lend twice in one turn.
    expect(s.turn).toBe(s0.turn);
    expect(canAct(s, LEND)).toBe(false);
    expect(previewAction(s, LEND).line).toMatch(/this turn/);
    // Next turn he can lend again; the gem thanks him only once.
    const next = act(s, WAIT).state;
    expect(canAct(next, LEND)).toBe(true);
    expect(lines(act(next, LEND).events)).toEqual([]);
  });

  it('lending stretches the hold: three waits no longer break it', () => {
    const s = play(holding().state, [LEND, WAIT, WAIT, WAIT]).state;
    expect(s.beat).toBe('holding');
    expect(s.hold).toBe(1);
  });

  it('there is nothing to lend to, and no one to put to sleep, before the hold', () => {
    const s = awake().state;
    expect(canAct(s, LEND)).toBe(false);
    expect(canAct({ ...s, actors: s.actors.map((a) => (a.id === 'abel' ? { ...a, pos: { x: -6.4, y: 0.4 } } : a)) }, sleep(0.5))).toBe(false);
  });

  it('puts the young soldier to sleep till morning from the hollow', () => {
    const s0 = holding().state;
    expect(dist(abel(s0).pos, actor(s0, NIGHT_LANTERN).pos)).toBeLessThan(TUNING.sleep.range);
    expect(canAct(s0, sleep(0.8))).toBe(true);
    const r = act(s0, sleep(0.8));
    const s = r.state;
    expect(r.events.map((e) => e.type)).toEqual(['word', 'drain', 'sleep', 'say', 'say', 'beat']);
    expect(r.events[0]).toEqual({ type: 'word', word: 'sleep' });
    expect(r.events[2]).toEqual({ type: 'sleep', target: NIGHT_LANTERN, wakeIn: null });
    expect(lines(r.events)).toEqual(['sleptDeep', 'goToMage']);
    expect(abel(s).strength).toBeCloseTo(abel(s0).strength - sleepCost(0.8));
    const soldier = actor(s, NIGHT_LANTERN);
    expect(soldier.state).toBe('asleep');
    expect(soldier.wakeIn).toBeUndefined();
    expect(s.beat).toBe('slept');
    expect(isOver(s)).toBe(true);
    // The hold is not spent by the spell: it carries on into the fight with the mage.
    expect(s.hold).toBe(s0.hold);
    // Asleep, he carries no lit lantern to find anyone with.
    expect(lanternAt(s)).toBeNull();
  });

  it('a light spell only makes him doze for a few turns', () => {
    const r = act(holding().state, sleep(0));
    const soldier = actor(r.state, NIGHT_LANTERN);
    expect(soldier.state).toBe('asleep');
    expect(soldier.wakeIn).toBe(Math.floor(TUNING.sleep.minDegrees * TUNING.sleep.dozeTurnsPerDegree));
    expect(r.events).toContainEqual({ type: 'sleep', target: NIGHT_LANTERN, wakeIn: soldier.wakeIn });
    expect(lines(r.events)).toEqual(['sleptDoze', 'goToMage']);
  });

  it('the spell has a reach, and only the young soldier can be put to sleep', () => {
    let s = holding().state;
    expect(canAct(s, { kind: 'sleep', target: NIGHT_MAGE, force: 0.5 })).toBe(false);
    s = setActor(s, 'abel', { pos: { x: -6.0, y: -3.0 } });
    expect(dist(abel(s).pos, actor(s, NIGHT_LANTERN).pos)).toBeGreaterThan(TUNING.sleep.range);
    expect(canAct(s, sleep(0.5))).toBe(false);
    expect(previewAction(s, sleep(0.5)).line).toMatch(/too far/);
  });

  it('walking into the light while the gem holds the mage: the shout breaks its grip', () => {
    const s0 = holding().state;
    // Round the birch and out from behind the oak, into the lantern's light by the fire.
    const into = { x: 3.2, y: -2.0 };
    expect(coverAt(s0, into).kind).toBe('lit');
    const r = act(s0, { kind: 'walk', to: into });
    expect(r.state.beat).toBe('caught');
    expect(r.state.hold).toBe(0);
    expect(r.events.map((e) => e.type)).toEqual(['walk', 'caught', 'say', 'holdBroken', 'say', 'beat']);
    expect(lines(r.events)).toEqual(['heldCaught1', 'heldCaught2']);
  });

  it('spending the last strength on the gem or the spell, he collapses', () => {
    const weak = (s: FightState) => setActor(s, 'abel', { strength: 1000 });
    const lent = act(weak(holding().state), LEND).state;
    expect(lent.beat).toBe('lost');
    const slept = act(weak(holding().state), sleep(0.8));
    expect(slept.state.beat).toBe('lost');
    expect(lines(slept.events)).toEqual(['lost']);
  });

  it('every way through the hold ends as it should', () => {
    const end = (steps: Action[]) => play(awake().state, steps).state;
    expect(end(NIGHT_ROUTES.slept).beat).toBe('slept');
    expect(actor(end(NIGHT_ROUTES.slept), NIGHT_LANTERN).wakeIn).toBeUndefined();
    expect(end(NIGHT_ROUTES.dozed).beat).toBe('slept');
    expect(actor(end(NIGHT_ROUTES.dozed), NIGHT_LANTERN).wakeIn).toBeGreaterThan(0);
    expect(end(NIGHT_ROUTES.broke).beat).toBe('broke');
    const slept = end(NIGHT_ROUTES.slept);
    expect(abel(slept).strength).toBeCloseTo(TUNING.body.abelMax - TUNING.night.lendCost - sleepCost(0.8));
    expect(slept.hold).toBe(TUNING.night.holdTurns + 1);
  });

  it('the hold plays the same way every time', () => {
    const a = play(awake().state, NIGHT_ROUTES.slept);
    const b = play(awake().state, NIGHT_ROUTES.slept);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});
