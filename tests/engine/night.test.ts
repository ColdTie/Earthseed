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
  type Action,
  type FightEvent,
  type FightState,
} from '../../src/engine';
import { NIGHT_CAMP, NIGHT_LANTERN, NIGHT_TRACK } from '../../src/data/night';
import { NIGHT_ROUTES } from '../../src/data/routes';
import { lines, play } from './helpers';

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
    expect(state.beat).toBe('arrived');
    expect(isOver(state)).toBe(true);
    expect(state.stop).toBe(lastStop());
    expect(events.some((e) => e.type === 'caught')).toBe(false);
    expect(lines(events)).toContain('nightClose');
    expect(lines(events).slice(-3)).toEqual(['nightArrived1', 'nightArrived2', 'nightArrived3']);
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
      expect(isOver(s), name).toBe(true);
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
