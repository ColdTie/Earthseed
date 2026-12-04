import { describe, expect, it } from 'vitest';
import { abel, act, actor, canAct, createFight, OPENING_LINES, planStrike, type FightState } from '../../src/engine';
import { TUNING } from '../../src/data/tuning';
import { LINES } from '../../src/data/dialogue';
import { afterFirstKill, lines, place, play, setActor, strength } from './helpers';

const MAX = TUNING.body.abelMax;

/** Turn 2, after the soldiers have reacted to the first kill. */
function turnTwo(): FightState {
  // Nothing has happened between the kill and the start of turn 2 except the soldiers turning.
  return afterFirstKill();
}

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
    expect(lines(r.events)).toEqual(expect.arrayContaining(['shellForms', 'firstKill', 'soldiersTurn']));
  });

  it('the soldiers only turn on him, they do not hit him that turn', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    expect(r.events.some((e) => e.type === 'swing')).toBe(false);
  });

  it('costs the shell plus the first turn of upkeep', () => {
    const s = afterFirstKill();
    expect(strength(s)).toBeCloseTo(MAX - TUNING.branch.shellFormCost - TUNING.branch.shellUpkeep);
  });

  it('turn 2 opens with the gem teaching him to turn the ward off', () => {
    const r = play(createFight(), [{ kind: 'pickUp' }, { kind: 'strike', target: 'rearguard' }]);
    expect(r.state.turn).toBe(2);
    expect(r.state.unlocked).toEqual(['release']);
    expect(lines(r.events)).toEqual(expect.arrayContaining(['gemRelease1', 'gemRelease2']));
    expect(r.state.intents.length).toBe(2);
    expect(r.state.intents.every((i) => i.kind === 'advance' || i.kind === 'swing')).toBe(true);
  });
});

describe('the warded branch', () => {
  it('drains him every turn until released', () => {
    let s = turnTwo();
    s = place(s, 'abel', { x: -7, y: -5 }); // far away, so nobody reaches him
    s = setActor(s, 'sergeant', { pos: { x: 8, y: -5 } });
    s = setActor(s, 'spearman', { pos: { x: 8, y: -3 } });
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

  it('left on, the ward alone can drain him into collapse', () => {
    let s = turnTwo();
    s = place(s, 'abel', { x: -7, y: -5 });
    s = setActor(s, 'abel', { strength: TUNING.branch.shellUpkeep * 0.5 });
    s = setActor(s, 'sergeant', { pos: { x: 8, y: -5 } });
    s = setActor(s, 'spearman', { pos: { x: 8, y: -3 } });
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

describe('the pressure lesson', () => {
  it('push is locked until he lands a branch hit after the first lesson', () => {
    let s = turnTwo();
    expect(canAct(s, { kind: 'push', target: 'sergeant', force: 0.5 })).toBe(false);
    s = place(s, 'abel', { x: 0, y: -3 });
    s = setActor(s, 'sergeant', { pos: { x: 1.2, y: -3 } });
    s = act(s, { kind: 'release' }).state;
    const r = act(s, { kind: 'strike', target: 'sergeant' });
    expect(r.state.unlocked).toContain('push');
    expect(lines(r.events)).toEqual(expect.arrayContaining(['gemPush1', 'gemPush2']));
  });

  it('comes anyway by turn 4 if he never hits anyone', () => {
    let s = turnTwo();
    s = place(s, 'abel', { x: -7, y: -5 });
    s = act(s, { kind: 'release' }).state;
    s = setActor(s, 'sergeant', { pos: { x: 8, y: -5 } });
    s = setActor(s, 'spearman', { pos: { x: 8, y: 0 } });
    while (s.turn < TUNING.script.pushFallbackTurn) s = act(s, { kind: 'wait' }).state;
    expect(s.unlocked).toContain('push');
  });
});

describe('pushing', () => {
  function armed(): FightState {
    let s = turnTwo();
    s = act(s, { kind: 'release' }).state;
    return { ...s, unlocked: ['release', 'push'] };
  }

  it('a blast toward the river sweeps a soldier away', () => {
    let s = armed();
    s = place(s, 'abel', { x: 4, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: 1.5 } });
    const r = act(s, { kind: 'push', target: 'sergeant', force: 0.6 });
    expect(actor(r.state, 'sergeant').state).toBe('swept');
    expect(strength(r.state)).toBeLessThan(strength(s));
  });

  it('into the oak dazes him; the next blow knocks him out', () => {
    let s = armed();
    const oak = s.arena.trees.find((t) => t.id === 'oak')!;
    s = place(s, 'abel', { x: oak.pos.x, y: oak.pos.y - 3.5 });
    s = setActor(s, 'sergeant', { pos: { x: oak.pos.x, y: oak.pos.y - 1.5 } });
    s = setActor(s, 'spearman', { pos: { x: -7, y: -5 } });
    s = act(s, { kind: 'push', target: 'sergeant', force: 0.8 }).state;
    // Still down through the soldiers' turn, and shown as dazed for the next one.
    expect(actor(s, 'sergeant').state).toBe('dazed');
    expect(s.intents.find((i) => i.actor === 'sergeant')?.kind).toBe('dazed');
    const finished = act(s, { kind: 'strike', target: 'sergeant' }).state;
    expect(actor(finished, 'sergeant').state).toBe('out');
  });

  it('a dazed soldier left alone gets up after a round', () => {
    let s = armed();
    s = place(s, 'abel', { x: -7, y: -5 });
    s = setActor(s, 'spearman', { pos: { x: 8, y: -5 } });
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

  it('throwing one soldier into the other floors both', () => {
    let s = armed();
    s = place(s, 'abel', { x: -4, y: -3 });
    s = setActor(s, 'sergeant', { pos: { x: -2, y: -3 } });
    s = setActor(s, 'spearman', { pos: { x: 0, y: -3 } });
    const r = act(s, { kind: 'push', target: 'sergeant', force: 0.7 });
    const push = r.events.find((e) => e.type === 'push');
    expect(push && push.type === 'push' && push.outcome).toBe('collide');
    // Both were dazed, so both spent the soldiers' turn getting up and nobody swung.
    expect(r.events.some((e) => e.type === 'swing')).toBe(false);
  });

  it('pushing both into the river wins the fight', () => {
    let s = armed();
    s = place(s, 'abel', { x: 4, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: 1.5 } });
    s = setActor(s, 'spearman', { pos: { x: 6, y: -5.5 } });
    s = act(s, { kind: 'push', target: 'sergeant', force: 0.6 }).state;
    s = setActor(s, 'spearman', { pos: { x: 4.5, y: 1.8 } });
    s = place(s, 'abel', { x: 4.5, y: -1.5 });
    const r = act(s, { kind: 'push', target: 'spearman', force: 0.6 });
    expect(r.state.beat).toBe('won');
    expect(lines(r.events)).toEqual(expect.arrayContaining(['won1', 'won2']));
  });
});

describe('soldiers', () => {
  function closeFight(): FightState {
    let s = turnTwo();
    s = act(s, { kind: 'release' }).state;
    s = place(s, 'abel', { x: -2, y: -3 });
    s = setActor(s, 'sergeant', { pos: { x: 0.5, y: -3 } });
    s = setActor(s, 'spearman', { pos: { x: 7, y: -5 } });
    // Re-plan from these positions, as the start of a turn would.
    return play({ ...s, intents: [] }, []).state;
  }

  it('commit to swinging at where Abel stands, and do it', () => {
    let s = closeFight();
    s = { ...s, intents: [{ kind: 'swing', actor: 'sergeant', at: { x: -2, y: -3 } }, { kind: 'advance', actor: 'spearman', to: { x: 6, y: -4 } }] };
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
    expect(abel(s).pos.y).toBeLessThan(s.arena.riverBankY);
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
    s = setActor(s, 'spearman', { pos: { x: 8, y: -5 } });
    const r = act(s, { kind: 'walk', to: { x: 1, y: -4 } });
    expect(abel(r.state).pos.y).toBeLessThan(-3.5);
  });
});
