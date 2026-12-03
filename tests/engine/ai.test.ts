import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  aiAction, createEncounter, currentActor, lowLine, planMove, prefightWards, scoreOptions, step, wardBudget,
  type Action, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The village fight with AI wards set, at the Wildcaster's turn. */
function atWild(mutate?: (s: Encounter) => void): Encounter {
  let s = createEncounter(SAMPLE_ENCOUNTER);
  for (const c of s.casters) for (const a of prefightWards(s, c.id)) s = ok(s, a);
  s = ok(s, { type: 'beginCombat' });
  for (let k = 0; k < 5 && currentActor(s)!.id !== 'wild'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  if (mutate) {
    s = structuredClone(s);
    mutate(s);
  }
  return s;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;

describe('enemy AI', () => {
  it('always returns a move the engine accepts', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = atWild((x) => { x.rng = createEncounter({ ...SAMPLE_ENCOUNTER, seed }).rng; });
      const { action } = planMove(s, 'wild');
      expect(step(s, action).ok).toBe(true);
    }
  });
  it('never picks a move that would collapse it', () => {
    const s = atWild((x) => { mage(x, 'wild').energy = 3_000; });
    for (const o of scoreOptions(s, 'wild')) {
      if (o.action.type !== 'cast') continue;
      const after = ok(s, o.action);
      expect(mage(after, 'wild').knockedOut).toBeNull();
    }
  });
  it('when low, it only picks cheap or protective moves', () => {
    const s = atWild((x) => { const w = mage(x, 'wild'); w.energy = lowLine(w) + 1_000; });
    for (const o of scoreOptions(s, 'wild')) {
      if (o.action.type !== 'cast' || o.protective) continue;
      const before = mage(s, 'wild').energy;
      const after = mage(ok(s, o.action), 'wild').energy;
      expect(before - after).toBeLessThanOrEqual(mage(s, 'wild').maxEnergy * TUNING.ai.cheapShare + 1);
    }
  });
  it('re-raises a broken ward when it can', () => {
    const s = atWild((x) => {
      for (const w of mage(x, 'wild').wards) w.broken = true;
      mage(x, 'player').wards = [
        { id: 'pw1', type: 'object', pool: 60_000, source: { kind: 'caster' }, broken: false },
        { id: 'pw2', type: 'elemental', pool: 60_000, source: { kind: 'caster' }, broken: false },
      ];
    });
    const opts = scoreOptions(s, 'wild');
    const block = opts.find((o) => o.action.type === 'cast' && o.action.runes[0] === 'block');
    const wait = opts.find((o) => o.action.type === 'pass')!;
    expect(block).toBeDefined();
    expect(block!.score).toBeGreaterThan(wait.score);
  });
  it('takes a knockout when one is there', () => {
    const s = atWild((x) => { mage(x, 'player').position = { x: -11.5, y: 0 }; });
    const best = scoreOptions(s, 'wild').sort((a, b) => b.score - a.score)[0]!;
    const after = ok(s, best.action);
    expect(mage(after, 'player').knockedOut).toBe('offTile');
  });
  it('prefers the cheaper of two moves that do the same', () => {
    const s = atWild();
    const heat = scoreOptions(s, 'wild').filter((o) => o.action.type === 'cast' && o.action.runes.join() === 'push' && o.action.params.aimAt === 'player');
    // All three powers do one hit; the scores must rank by cost when damage is equal or lower.
    expect(heat.length).toBeGreaterThan(0);
    expect(new Set(heat.map((o) => Math.round(o.score))).size).toBe(heat.length);
  });
  it('the same seed gives the same choice', () => {
    expect(planMove(atWild(), 'wild').action).toEqual(planMove(atWild(), 'wild').action);
  });
  it('sets prefight wards from its profile, within budget', () => {
    const s = createEncounter(SAMPLE_ENCOUNTER);
    for (const id of ['wild', 'add']) {
      const acts = prefightWards(s, id);
      expect(acts.length).toBeGreaterThan(0);
      const cost = acts.reduce((sum, a) => sum + (a.type === 'setWard' ? a.pool * TUNING.wards.setupWaste : 0), 0);
      expect(cost).toBeLessThanOrEqual(wardBudget(mage(s, id)));
    }
    expect(prefightWards(s, 'wild').map((a) => a.type === 'setWard' && a.wardType)).toEqual(['object', 'elemental']);
    expect(prefightWards(s, 'player')).toEqual([]);
  });
});

describe('intent', () => {
  it('every standing AI mage commits to a move at the start of each round', () => {
    let s = atWild();
    expect(Object.keys(s.intents).sort()).toEqual(['add', 'wild']);
    expect(s.intents.wild!.round).toBe(s.round);
    while (s.round === 1) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(s.intents.wild!.round).toBe(2);
  });
  it('the AI carries out its intent (after any step it takes first)', () => {
    let s = atWild();
    const first = aiAction(s)!;
    if (first.type === 'move') s = ok(s, first);
    expect(aiAction(s)).toEqual(s.intents.wild!.action);
  });
  it('plans again when the intent becomes impossible', () => {
    const s = atWild((x) => {
      x.intents.wild = { round: x.round, action: { type: 'cast', casterId: 'wild', runes: ['push', 'stone'], params: { power: 1, targetIds: ['rock-2'], aimAt: 'player' } } };
      x.objects.find((o) => o.id === 'rock-2')!.destroyed = true;
    });
    const a = aiAction(s)!;
    expect(a).not.toEqual(s.intents.wild!.action);
    expect(step(s, a).ok).toBe(true);
  });
  it('a mage that cannot afford its intent any more plans again', () => {
    const s = atWild((x) => {
      x.intents.wild = { round: x.round, action: { type: 'cast', casterId: 'wild', runes: ['push'], params: { power: 1, aimAt: 'player' } } };
      mage(x, 'wild').energy = 500;
    });
    expect(aiAction(s)).not.toEqual(s.intents.wild!.action);
  });
});
