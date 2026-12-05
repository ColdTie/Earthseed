import { describe, expect, it } from 'vitest';
import {
  abel,
  act,
  actor,
  canAct,
  createFight,
  dist,
  enterCircle,
  knockoutForce,
  onTile,
  OPENING_LINES,
  planStrike,
  type FightEvent,
  type FightState,
} from '../../src/engine';
import { TUNING } from '../../src/data/tuning';
import { LINES } from '../../src/data/dialogue';
import { RIVERBANK_RUNNER } from '../../src/data/riverbank';
import type { Lesson } from '../../src/engine/types';
import { afterFirstKill, lines, place, play, setActor, strength } from './helpers';

const MAX = TUNING.body.abelMax;

/** Turn 2, after the soldiers have reacted to the first kill. */
function turnTwo(): FightState {
  // Nothing has happened between the kill and the start of turn 2 except the soldiers reacting.
  return afterFirstKill();
}

/** Turn 3 with the ward off: the sergeant has just committed to his charge. */
function turnThree(): { state: FightState; events: FightEvent[] } {
  return play(turnTwo(), [{ kind: 'release' }, { kind: 'wait' }]);
}

const walks = (events: FightEvent[], id: string) => events.flatMap((e) => (e.type === 'walk' && e.actor === id ? [e] : []));
const at = (events: FightEvent[], f: (e: FightEvent) => boolean): number => events.findIndex(f);
const said = (line: string) => (e: FightEvent) => e.type === 'say' && e.line === line;

describe('opening', () => {
  it('opens on the river scene with real lines', () => {
    for (const id of OPENING_LINES) expect(LINES[id]).toBeDefined();
    const s = createFight();
    expect(s.beat).toBe('intro');
    expect(s.intents.every((i) => i.kind === 'threaten')).toBe(true);
  });

  it('without the branch Abel has nothing to strike with', () => {
    const s = createFight();
    expect(canAct(s, { kind: 'strike', target: 'rearguard' })).toBe(false);
    expect(() => act(s, { kind: 'strike', target: 'rearguard' })).toThrow();
    expect(canAct(s, { kind: 'pickUp' })).toBe(true);
  });

  it('picking up the branch arms him and moves the story on, without ending the turn', () => {
    const { state, events } = play(createFight(), [{ kind: 'pickUp' }]);
    expect(state.hasBranch).toBe(true);
    expect(state.beat).toBe('firstStrike');
    expect(state.turn).toBe(1);
    expect(lines(events)).toContain('pickedUp');
    expect(canAct(state, { kind: 'pickUp' })).toBe(false);
  });

  it('only the rear guard is in reach of the first blow', () => {
    const s = play(createFight(), [{ kind: 'pickUp' }]).state;
    expect(planStrike(s, 'rearguard')).not.toBeNull();
    expect(planStrike(s, 'sergeant')).toBeNull();
  });
});

describe('the first blow', () => {
  it('the magic wraps the branch on its own and kills the rear guard', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    const s = r.state;
    expect(actor(s, 'rearguard').state).toBe('dead');
    expect(r.events.some((e) => e.type === 'shellForms')).toBe(true);
    expect(s.shellOn).toBe(true);
    expect(s.beat).toBe('fight');
    expect(lines(r.events)).toEqual(expect.arrayContaining(['shellForms', 'firstKill']));
  });

  it('nobody hits him that turn', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    expect(r.events.some((e) => e.type === 'swing')).toBe(false);
    expect(walks(r.events, 'sergeant')).toEqual([]);
  });

  it('the young soldier takes him for a Rider and runs off the tile', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    const runner = actor(r.state, RIVERBANK_RUNNER.id);
    expect(runner.state).toBe('fled');
    expect(onTile(r.state.arena, runner.pos)).toBe(false);
    const flee = r.events.find((e) => e.type === 'flee');
    expect(flee).toEqual({ type: 'flee', actor: RIVERBANK_RUNNER.id, from: { x: 4.6, y: -0.6 }, to: RIVERBANK_RUNNER.exit });
    // He shouts, he runs, he is gone, and the sergeant shouts after him, in that order.
    const order = [at(r.events, said('riderSeen')), at(r.events, (e) => e.type === 'flee'), at(r.events, said('runnerGone')), at(r.events, said('sergeantCalls'))];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // All of it before Abel's next turn begins.
    expect(order[3]).toBeLessThan(at(r.events, (e) => e.type === 'turn'));
  });

  it('costs the shell plus the first turn of upkeep', () => {
    const s = afterFirstKill();
    expect(strength(s)).toBeCloseTo(MAX - TUNING.branch.shellFormCost - TUNING.branch.shellUpkeep);
  });

  it('the new turn is announced before the gem speaks on it', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    const turnAt = r.events.findIndex((e) => e.type === 'turn');
    const lessonAt = r.events.findIndex((e) => e.type === 'say' && e.line === 'gemRelease1');
    expect(r.events[turnAt]).toEqual({ type: 'turn', turn: 2, fight: true });
    expect(turnAt).toBeLessThan(lessonAt);
  });

  it('turn 2 opens with the gem teaching him to turn the ward off', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    expect(r.state.turn).toBe(2);
    expect(r.state.unlocked).toEqual(['release']);
    expect(lines(r.events)).toEqual(expect.arrayContaining(['gemRelease1', 'gemRelease2']));
    // Only the sergeant is left, and he holds back for now.
    expect(r.state.intents).toEqual([{ kind: 'threaten', actor: 'sergeant' }]);
  });
});

describe('the runner', () => {
  it('is gone for good: nothing reaches him and he never comes back', () => {
    let s = { ...turnTwo(), unlocked: ['release', 'push'] as Lesson[] };
    expect(canAct(s, { kind: 'strike', target: RIVERBANK_RUNNER.id })).toBe(false);
    expect(canAct(s, { kind: 'push', target: RIVERBANK_RUNNER.id, force: 0.5 })).toBe(false);
    s = place(s, 'abel', { x: -7, y: -5 });
    s = act(s, { kind: 'release' }).state;
    for (let i = 0; i < 4; i++) {
      s = act(s, { kind: 'wait' }).state;
      expect(actor(s, RIVERBANK_RUNNER.id).state).toBe('fled');
      expect(s.intents.some((x) => x.actor === RIVERBANK_RUNNER.id)).toBe(false);
    }
  });

  it('runs a clear line past the trees and the family', () => {
    const s = createFight();
    const from = actor(s, RIVERBANK_RUNNER.id).pos;
    const R = TUNING.move.personRadius;
    for (const tree of s.arena.trees) expect(enterCircle(from, RIVERBANK_RUNNER.exit, tree.pos, tree.radius + R), tree.id).toBeNull();
    for (const f of s.actors.filter((a) => a.kind === 'family')) expect(enterCircle(from, RIVERBANK_RUNNER.exit, f.pos, 2 * R), f.id).toBeNull();
    // Off the tile on dry ground, never through the river.
    expect(onTile(s.arena, RIVERBANK_RUNNER.exit)).toBe(false);
    expect(RIVERBANK_RUNNER.exit.y).toBeLessThan(s.arena.riverBankY!);
  });
});

describe('the charge', () => {
  it('on turn 2 the sergeant holds back and push is still locked', () => {
    const s = turnTwo();
    expect(s.turn).toBe(2);
    expect(s.turn).toBeLessThan(TUNING.script.rushTurn);
    expect(canAct(s, { kind: 'push', target: 'sergeant', force: 0.5 })).toBe(false);
    // Holding is a real pause: he doesn't move or swing on it.
    const r = act(act(s, { kind: 'release' }).state, { kind: 'wait' });
    expect(walks(r.events, 'sergeant')).toEqual([]);
    expect(r.events.some((e) => e.type === 'swing')).toBe(false);
  });

  it('on turn 3 he commits to a charge at Abel, and the gem answers with the push first', () => {
    const { state: s, events } = turnThree();
    expect(s.turn).toBe(TUNING.script.rushTurn);
    expect(s.intents).toEqual([{ kind: 'swing', actor: 'sergeant', at: abel(s).pos, rush: true }]);
    expect(s.unlocked).toContain('push');
    expect(canAct(s, { kind: 'push', target: 'sergeant', force: 0.5 })).toBe(true);
    const order = [at(events, (e) => e.type === 'turn'), at(events, said('rushCall')), at(events, said('gemPush1')), at(events, said('gemPush2'))];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('the gem teaches the push on the charge even with the ward still on', () => {
    const s = play(turnTwo(), [{ kind: 'wait' }]).state;
    expect(s.shellOn).toBe(true);
    expect(s.unlocked).toContain('push');
  });

  it('runs further than a normal step, and hits Abel if he stays put', () => {
    const { state: s } = turnThree();
    const r = act(s, { kind: 'wait' });
    const [run] = walks(r.events, 'sergeant');
    expect(run?.run).toBe(true);
    const d = dist(run!.from, run!.to);
    expect(d).toBeGreaterThan(TUNING.move.soldierStep);
    expect(d).toBeLessThanOrEqual(TUNING.soldier.rushStep + 1e-9);
    const swing = r.events.find((e) => e.type === 'swing');
    expect(swing && swing.type === 'swing' && swing.hit).toBe(true);
    expect(strength(r.state)).toBeLessThan(strength(s));
  });

  it('misses if Abel steps out of the ring', () => {
    let s = turnThree().state;
    const me = abel(s).pos;
    s = act(s, { kind: 'walk', to: { x: me.x - 1, y: me.y - 3 } }).state;
    expect(dist(abel(s).pos, me)).toBeGreaterThan(TUNING.soldier.swingZone);
    const before = strength(s);
    const r = act(s, { kind: 'wait' });
    const swing = r.events.find((e) => e.type === 'swing');
    expect(swing && swing.type === 'swing' && swing.hit).toBe(false);
    expect(strength(r.state)).toBe(before);
  });

  it('from far off he charges only as far as a rush allows, then takes ordinary steps', () => {
    let s = act(turnTwo(), { kind: 'release' }).state;
    s = place(s, 'abel', { x: -8, y: -5 });
    s = act(s, { kind: 'wait' }).state;
    const [intent] = s.intents;
    expect(intent?.kind).toBe('advance');
    expect(intent && 'rush' in intent && intent.rush).toBe(true);
    let r = act(s, { kind: 'wait' });
    const [run] = walks(r.events, 'sergeant');
    expect(run?.run).toBe(true);
    expect(dist(run!.from, run!.to)).toBeCloseTo(TUNING.soldier.rushStep);
    // The charge is spent: from now on he walks.
    expect(r.state.intents.every((i) => !('rush' in i))).toBe(true);
    r = act(r.state, { kind: 'wait' });
    const [step] = walks(r.events, 'sergeant');
    expect(step?.run).toBeUndefined();
    expect(dist(step!.from, step!.to)).toBeLessThanOrEqual(TUNING.move.soldierStep + 1e-9);
  });

  it('a tree in his path stops the charge short, and the blow misses', () => {
    const pine = createFight().arena.trees.find((t) => t.id === 'pineSouth')!;
    let s = act(turnTwo(), { kind: 'release' }).state;
    s = setActor(s, 'sergeant', { pos: { x: pine.pos.x, y: pine.pos.y + 3 } });
    s = place(s, 'abel', { x: pine.pos.x, y: pine.pos.y - 1.4 });
    s = act(s, { kind: 'wait' }).state;
    expect(s.intents[0]?.kind).toBe('swing');
    const r = act(s, { kind: 'wait' });
    const sergeant = actor(r.state, 'sergeant').pos;
    expect(sergeant.y).toBeGreaterThan(pine.pos.y);
    expect(dist(sergeant, pine.pos)).toBeGreaterThanOrEqual(pine.radius + TUNING.move.personRadius - 1e-6);
    const swing = r.events.find((e) => e.type === 'swing');
    expect(swing && swing.type === 'swing' && swing.hit).toBe(false);
  });

  it('a hard push meets the charge and ends the fight', () => {
    const r = act(turnThree().state, { kind: 'push', target: 'sergeant', force: knockoutForce() });
    expect(actor(r.state, 'sergeant').state).toBe('out');
    expect(r.state.beat).toBe('won');
    expect(lines(r.events)).toEqual(expect.arrayContaining(['won1', 'won2']));
    expect(r.events.some((e) => e.type === 'swing')).toBe(false);
  });
});

describe('the warded branch', () => {
  it('drains him every turn until released', () => {
    let s = turnTwo();
    s = place(s, 'abel', { x: -7, y: -5 }); // far away, so nobody reaches him
    s = setActor(s, 'sergeant', { pos: { x: 8, y: -5 } });
    const before = strength(s);
    s = act(s, { kind: 'wait' }).state;
    expect(strength(s)).toBeCloseTo(before - TUNING.branch.shellUpkeep);
    s = act(s, { kind: 'release' }).state;
    expect(s.shellOn).toBe(false);
    const after = strength(s);
    s = act(s, { kind: 'wait' }).state;
    expect(strength(s)).toBeCloseTo(after);
  });

  it('turning the ward off is free, keeps the branch in hand and does not end the turn', () => {
    const s = turnTwo();
    const r = act(s, { kind: 'release' });
    expect(r.state.turn).toBe(s.turn);
    expect(r.state.hasBranch).toBe(true);
    expect(strength(r.state)).toBe(strength(s));
    expect(lines(r.events)).toContain('released');
    expect(canAct(r.state, { kind: 'release' })).toBe(false);
  });

  it('Abel says the word for letting go as he turns it off', () => {
    const r = act(turnTwo(), { kind: 'release' });
    expect(r.events.slice(0, 2)).toEqual([{ type: 'word', word: 'release' }, { type: 'shellReleased' }]);
  });

  it('left on, the ward alone can drain him into collapse', () => {
    let s = turnTwo();
    s = place(s, 'abel', { x: -7, y: -5 });
    s = setActor(s, 'abel', { strength: TUNING.branch.shellUpkeep * 0.5 });
    s = setActor(s, 'sergeant', { pos: { x: 8, y: -5 } });
    const r = act(s, { kind: 'wait' });
    expect(r.state.beat).toBe('lost');
    expect(strength(r.state)).toBe(0);
    expect(lines(r.events)).toContain('lost');
    expect(canAct(r.state, { kind: 'wait' })).toBe(false);
  });

  it('a warded blow drops a soldier; a bare one only staggers him', () => {
    let s = turnTwo();
    s = place(s, 'abel', { x: 0, y: -3 });
    s = setActor(s, 'sergeant', { pos: { x: 1.2, y: -3 } });
    const warded = act(s, { kind: 'strike', target: 'sergeant' }).state;
    expect(actor(warded, 'sergeant').state).toBe('out');
    const bare = act(act(s, { kind: 'release' }).state, { kind: 'strike', target: 'sergeant' }).state;
    expect(actor(bare, 'sergeant').state).not.toBe('out');
    expect(actor(bare, 'sergeant').strength).toBe(TUNING.soldier.hits - TUNING.branch.bareHits);
  });
});

describe('pushing', () => {
  function armed(): FightState {
    let s = turnTwo();
    s = act(s, { kind: 'release' }).state;
    return { ...s, unlocked: ['release', 'push'] };
  }

  it('is cast with its word, said before the blast', () => {
    const r = act(armed(), { kind: 'push', target: 'sergeant', force: 0.5 });
    expect(r.events[0]).toEqual({ type: 'word', word: 'push' });
    expect(r.events.findIndex((e) => e.type === 'push')).toBeGreaterThan(0);
  });

  it('a blast toward the river sweeps a soldier away', () => {
    let s = armed();
    s = place(s, 'abel', { x: 4, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: 1.5 } });
    const r = act(s, { kind: 'push', target: 'sergeant', force: 0.6 });
    expect(actor(r.state, 'sergeant').state).toBe('swept');
    expect(strength(r.state)).toBeLessThan(strength(s));
  });

  /** Abel south of the sergeant: a push sends him straight toward the oak. */
  function atTheOak(): FightState {
    let s = armed();
    const oak = s.arena.trees.find((t) => t.id === 'oak')!;
    s = place(s, 'abel', { x: oak.pos.x, y: oak.pos.y - 3.5 });
    return setActor(s, 'sergeant', { pos: { x: oak.pos.x, y: oak.pos.y - 1.5 } });
  }

  it('a blast past the south edge sends him over the bank, and he is gone', () => {
    let s = armed();
    s = place(s, 'abel', { x: 0, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 0, y: -4.5 } });
    const r = act(s, { kind: 'push', target: 'sergeant', force: 0.8 });
    const push = r.events.find((e) => e.type === 'push');
    expect(push && push.type === 'push' && push.outcome).toBe('edge');
    expect(actor(r.state, 'sergeant').state).toBe('fell');
    expect(r.state.beat).toBe('won');
  });

  it('a gentle push into the oak dazes him; the next blow knocks him out', () => {
    let s = act(atTheOak(), { kind: 'push', target: 'sergeant', force: 0.5 }).state;
    // Still down through the soldiers' turn, and shown as dazed for the next one.
    expect(actor(s, 'sergeant').state).toBe('dazed');
    expect(s.intents.find((i) => i.actor === 'sergeant')?.kind).toBe('dazed');
    const finished = act(s, { kind: 'strike', target: 'sergeant' }).state;
    expect(actor(finished, 'sergeant').state).toBe('out');
  });

  it('a hard push into the oak knocks him out cold', () => {
    const r = act(atTheOak(), { kind: 'push', target: 'sergeant', force: 0.8 });
    const push = r.events.find((e) => e.type === 'push');
    expect(push && push.type === 'push' && push.outcome).toBe('tree');
    expect(push && push.type === 'push' && push.knockout).toBe(true);
    expect(actor(r.state, 'sergeant').state).toBe('out');
  });

  describe('on open ground', () => {
    /**
     * Abel west of the sergeant with nothing behind him for metres. A second man stands far off
     * (the young soldier, brought back for the test) so the fight goes on after the push.
     */
    function openGround(): FightState {
      let s = armed();
      s = place(s, 'abel', { x: -6, y: -4 });
      s = setActor(s, 'sergeant', { pos: { x: -4, y: -4 } });
      return setActor(s, 'spearman', { pos: { x: 7, y: -5 }, state: 'up' });
    }

    it('a hard enough push knocks him out cold', () => {
      const s = openGround();
      const r = act(s, { kind: 'push', target: 'sergeant', force: knockoutForce() });
      const push = r.events.find((e) => e.type === 'push');
      expect(push && push.type === 'push' && push.outcome).toBe('knockedDown');
      expect(actor(r.state, 'sergeant').state).toBe('out');
      // He stays down for good.
      const later = act(act(r.state, { kind: 'wait' }).state, { kind: 'wait' }).state;
      expect(actor(later, 'sergeant').state).toBe('out');
    });

    it('just short of that he is only knocked flat, and gets back up', () => {
      const s = openGround();
      let r = act(s, { kind: 'push', target: 'sergeant', force: knockoutForce() - 0.02 });
      expect(actor(r.state, 'sergeant').state).toBe('dazed');
      r = act(r.state, { kind: 'wait' });
      expect(actor(r.state, 'sergeant').state).toBe('up');
    });

    it('costs more the harder he pushes', () => {
      const s = openGround();
      const soft = strength(act(s, { kind: 'push', target: 'sergeant', force: 0.3 }).state);
      const hard = strength(act(s, { kind: 'push', target: 'sergeant', force: 1 }).state);
      expect(hard).toBeLessThan(soft);
    });
  });

  it('a dazed soldier left alone gets up after a round', () => {
    let s = armed();
    s = place(s, 'abel', { x: -7, y: -5 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: -4 }, state: 'dazed', stun: TUNING.soldier.dazedTurns });
    s = act(s, { kind: 'wait' }).state;
    expect(actor(s, 'sergeant').state).toBe('dazed');
    s = act(s, { kind: 'wait' }).state;
    expect(actor(s, 'sergeant').state).toBe('up');
  });

  it('a dazed soldier loses his next turn, and any blow then knocks him out', () => {
    let s = armed();
    s = place(s, 'abel', { x: 0, y: -3 });
    s = setActor(s, 'sergeant', { pos: { x: 1.2, y: -3 }, state: 'dazed' });
    s = { ...s, intents: s.intents.map((i) => (i.actor === 'sergeant' ? { kind: 'dazed', actor: 'sergeant' } : i)) };
    const r = act(s, { kind: 'strike', target: 'sergeant' });
    expect(actor(r.state, 'sergeant').state).toBe('out');
  });

  /**
   * The sergeant between Abel and a second soldier, in a line. The young soldier is brought back
   * for this: in the Riverbank he has already run, but the rule holds wherever two men stand.
   */
  function inALine(): FightState {
    let s = armed();
    s = place(s, 'abel', { x: -4, y: -3 });
    s = setActor(s, 'sergeant', { pos: { x: -2, y: -3 } });
    return setActor(s, 'spearman', { pos: { x: 0, y: -3 }, state: 'up' });
  }

  it('throwing one soldier into the other floors both', () => {
    const r = act(inALine(), { kind: 'push', target: 'sergeant', force: 0.5 });
    const push = r.events.find((e) => e.type === 'push');
    expect(push && push.type === 'push' && push.outcome).toBe('collide');
    expect(actor(r.state, 'sergeant').state).toBe('dazed');
    expect(actor(r.state, 'spearman').state).toBe('dazed');
    // Both were dazed, so both spent the soldiers' turn getting up and nobody swung.
    expect(r.events.some((e) => e.type === 'swing')).toBe(false);
  });

  it('thrown hard into the other, the thrown man is out cold and the other goes down', () => {
    const r = act(inALine(), { kind: 'push', target: 'sergeant', force: 0.9 });
    expect(actor(r.state, 'sergeant').state).toBe('out');
    expect(actor(r.state, 'spearman').state).toBe('dazed');
  });

  it('sweeping the last soldier into the river wins the fight', () => {
    let s = armed();
    s = place(s, 'abel', { x: 4, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: 1.5 } });
    const r = act(s, { kind: 'push', target: 'sergeant', force: 0.6 });
    expect(r.state.beat).toBe('won');
    expect(lines(r.events)).toEqual(expect.arrayContaining(['won1', 'won2']));
  });
});

describe('soldiers', () => {
  function closeFight(): FightState {
    let s = turnTwo();
    s = act(s, { kind: 'release' }).state;
    s = place(s, 'abel', { x: -2, y: -3 });
    return setActor(s, 'sergeant', { pos: { x: 0.5, y: -3 } });
  }

  it('commit to swinging at where Abel stands, and do it', () => {
    let s = closeFight();
    s = { ...s, intents: [{ kind: 'swing', actor: 'sergeant', at: { x: -2, y: -3 } }] };
    const r = act(s, { kind: 'wait' });
    const swing = r.events.find((e) => e.type === 'swing');
    expect(swing && swing.type === 'swing' && swing.hit).toBe(true);
    expect(strength(r.state)).toBeLessThan(strength(s));
  });

  it('miss if Abel steps out of the marked spot', () => {
    let s = closeFight();
    s = { ...s, intents: [{ kind: 'swing', actor: 'sergeant', at: { x: -2, y: -3 } }] };
    s = act(s, { kind: 'walk', to: { x: -4.5, y: -3 } }).state;
    const before = strength(s);
    const r = act(s, { kind: 'wait' });
    const swing = r.events.find((e) => e.type === 'swing');
    expect(swing && swing.type === 'swing' && swing.hit).toBe(false);
    expect(strength(r.state)).toBe(before);
  });

  it('walk only as far as the turn allows and never into the river', () => {
    let s = closeFight();
    s = act(s, { kind: 'walk', to: { x: -2, y: 8 } }).state;
    expect(abel(s).pos.y).toBeLessThan(s.arena.riverBankY!);
    expect(s.walked).toBeLessThanOrEqual(TUNING.move.abelStep + 1e-9);
  });
});

describe('determinism', () => {
  it('the same seed and actions replay identically', () => {
    const run = () => {
      let s = turnTwo();
      for (let i = 0; i < 4 && s.beat === 'fight'; i++) s = act(s, { kind: 'wait' }).state;
      return s;
    };
    expect(run()).toEqual(run());
  });
});

describe('walking past someone', () => {
  it('a man already touching Abel never pins him in place', () => {
    let s = afterFirstKill();
    s = act(s, { kind: 'release' }).state;
    s = place(s, 'abel', { x: 0, y: -2 });
    // Exactly in contact, a hair outside the touching distance.
    s = setActor(s, 'sergeant', { pos: { x: 2 * TUNING.move.personRadius + 0.001, y: -2 } });
    const r = act(s, { kind: 'walk', to: { x: 1, y: -4 } });
    expect(abel(r.state).pos.y).toBeLessThan(-3.5);
  });
});
