/** The mentor's lesson (spec 6.1) and the campaign's life ledger. */
import { describe, expect, it } from 'vitest';
import { BURNING_VILLAGE, THE_LESSON } from '../../src/data/scenarios';
import { TUNING } from '../../src/data/tuning';
import { GameSession } from '../../src/game/session';
import { LifeLedger } from '../../src/game/lifeLedger';
import { goalStatus } from '../../src/engine';
import type { KeyValueStore } from '../../src/ui/sigilStore';

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('the life ledger', () => {
  it('starts clean, adds draws and deaths, and comes back from storage', () => {
    const m = memory();
    const l = new LifeLedger(m);
    expect(l.snapshot()).toEqual({ debt: 0, lives: 0, learned: false, firstDraw: false, breakLearned: false });
    l.addDraw(1000);
    l.addDeath(500);
    l.markLearned();
    l.markFirstDraw();
    l.markBreakLearned();
    expect(new LifeLedger(m).snapshot()).toEqual({ debt: 1500, lives: 1, learned: true, firstDraw: true, breakLearned: true });
  });
  it('broken or blocked storage means a clean slate, never a crash', () => {
    const m = memory();
    m.data.set('magic-engine.life.v1', '{nope');
    expect(new LifeLedger(m).debt).toBe(0);
    const bad: KeyValueStore = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    const l = new LifeLedger(bad);
    l.addDraw(5);
    expect(l.debt).toBe(5);
    expect(new LifeLedger(null).learned).toBe(false);
  });
});

describe("the mentor's lesson", () => {
  it('has no enemies, a mentor to watch, and does not end until two living things are drawn', () => {
    const session = new GameSession({ scenario: THE_LESSON, ledger: new LifeLedger(memory()) });
    const s = session.state;
    expect(s.casters.map((c) => c.id)).toEqual(['player']);
    expect(s.villagers.map((v) => v.name)).toEqual(['Old Hesper']);
    expect(s.phase).toBe('combat');
    expect(session.isPlayersTurn).toBe(true);
    expect(session.player.canDraw).toBe(true);
    expect(goalStatus(s)?.detail).toBe('nothing drawn yet');
    // Passing does not end it.
    expect(session.pass().ok).toBe(true);
    expect(session.state.phase).toBe('combat');
  });

  it('two draws finish the lesson, teach the secret, and the ledger remembers', () => {
    const ledger = new LifeLedger(memory());
    const session = new GameSession({ scenario: THE_LESSON, ledger });
    const r1 = session.cast(['cool', 'water'], { power: 0.2, targetIds: ['puddle-1'], drawFrom: 'grass-7' });
    expect(r1).toEqual({ ok: true });
    expect(goalStatus(session.state)?.progress).toBe(1);
    expect(session.state.phase).toBe('combat');
    expect(ledger.debt).toBeGreaterThan(0);
    expect(ledger.learned).toBe(false);
    const r2 = session.cast(['cool', 'water'], { power: 0.2, targetIds: ['puddle-2'], drawFrom: 'pine-2' });
    expect(r2).toEqual({ ok: true });
    expect(session.state.phase).toBe('over');
    expect(session.state.result).toEqual({ winner: 'player', reason: 'goal' });
    expect(ledger.learned).toBe(true);
    expect(session.state.lifeDebt).toBeGreaterThanOrEqual(ledger.debt - 1);
  });

  it('elsewhere the secret is known only once the lesson is done, and the debt carries in', () => {
    const m = memory();
    const before = new GameSession({ scenario: BURNING_VILLAGE, ledger: new LifeLedger(m) });
    expect(before.player.canDraw).toBeFalsy();
    const taught = new LifeLedger(m);
    taught.markLearned();
    taught.addDraw(TUNING.life.grassLife);
    const after = new GameSession({ scenario: BURNING_VILLAGE, ledger: new LifeLedger(m) });
    expect(after.player.canDraw).toBe(true);
    expect(after.state.lifeDebt).toBe(TUNING.life.grassLife);
  });
});
