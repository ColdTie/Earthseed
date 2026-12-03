import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { createEncounter, currentActor, energyShare, isOffTile, step, type Encounter } from '../../src/engine';
import { duel, find, ok } from './helpers';

function passRound(s: Encounter): Encounter {
  const start = s.round;
  while (s.phase === 'combat' && s.round === start) {
    s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  }
  return s;
}

function threeWay(seed: number): Encounter {
  return createEncounter({
    seed,
    tile: { width: 24, depth: 16 },
    casters: [
      { id: 'a', name: 'A', side: 'player', stats: { stores: 5, fitness: 2, mind: 5 }, position: { x: -5, y: 0 } },
      { id: 'b', name: 'B', side: 'enemy', stats: { stores: 5, fitness: 9, mind: 5 }, position: { x: 5, y: 0 } },
      { id: 'c', name: 'C', side: 'enemy', stats: { stores: 5, fitness: 5, mind: 5 }, position: { x: 5, y: 3 } },
    ],
    objects: [],
  });
}

describe('initiative and turns', () => {
  it('initiative is d20 + Fitness, sorted high to low', () => {
    const s = ok(threeWay(11), { type: 'beginCombat' });
    const scores = s.order.map((id) => s.initiative[id]!);
    expect([...scores].sort((x, y) => y - x)).toEqual(scores);
    for (const c of s.casters) {
      const roll = s.initiative[c.id]! - c.stats.fitness;
      expect(roll).toBeGreaterThanOrEqual(1);
      expect(roll).toBeLessThanOrEqual(TUNING.rounds.initiativeDie);
    }
  });
  it('the same seed gives the same order', () => {
    const a = ok(threeWay(99), { type: 'beginCombat' });
    const b = ok(threeWay(99), { type: 'beginCombat' });
    expect(a.order).toEqual(b.order);
    expect(a.initiative).toEqual(b.initiative);
  });
  it('one action per turn: the next caster acts, and acting out of turn is refused', () => {
    const s = ok(duel(), { type: 'beginCombat' });
    const first = currentActor(s)!.id;
    const other = first === 'p' ? 'e' : 'p';
    expect(step(s, { type: 'pass', casterId: other }).ok).toBe(false);
    const s2 = ok(s, { type: 'pass', casterId: first });
    expect(currentActor(s2)!.id).toBe(other);
    expect(step(s2, { type: 'pass', casterId: first }).ok).toBe(false);
  });
  it('step never changes its input', () => {
    const s = ok(duel(), { type: 'beginCombat' });
    const snapshot = JSON.stringify(s);
    step(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(JSON.stringify(s)).toBe(snapshot);
  });
  it('knocked-out casters are skipped', () => {
    let s = ok(threeWay(5), { type: 'beginCombat' });
    s = structuredClone(s);
    find(s, 'c').knockedOut = 'offTile';
    s = passRound(s);
    for (let i = 0; i < s.order.length - 1; i++) {
      const a = currentActor(s)!;
      expect(a.id).not.toBe('c');
      s = ok(s, { type: 'pass', casterId: a.id });
    }
  });
  it('regen runs at the start of each own turn', () => {
    let s = ok(duel(), { type: 'beginCombat' });
    s = structuredClone(s);
    for (const c of s.casters) c.energy = c.maxEnergy / 2;
    const first = currentActor(s)!.id;
    s = passRound(s);
    expect(find(s, first).energy).toBeGreaterThan(find(s, first).maxEnergy / 2);
  });
});

describe('rounds and results', () => {
  it('after the last round, the side that dealt clearly more harm wins', () => {
    let s = ok(duel(), { type: 'beginCombat' });
    s = structuredClone(s);
    s.harm = { player: 3_000_000, enemy: 400_000 };
    for (let r = 0; r < TUNING.rounds.count; r++) s = passRound(s);
    expect(s.phase).toBe('over');
    expect(s.result).toEqual({ winner: 'player', reason: 'harmLead' });
  });
  it('sitting back does not win: more energy left but less harm loses', () => {
    let s = ok(duel(), { type: 'beginCombat' });
    s = structuredClone(s);
    find(s, 'p').energy = find(s, 'p').maxEnergy * 0.3;
    s.harm = { player: 2_000_000, enemy: 0 };
    for (let r = 0; r < TUNING.rounds.count; r++) s = passRound(s);
    expect(s.result?.winner).toBe('player');
  });
  it('a close result goes to sudden death, which ends only on a knockout', () => {
    let s = ok(duel(), { type: 'beginCombat' });
    for (let r = 0; r < TUNING.rounds.count; r++) s = passRound(s);
    expect(s.phase).toBe('combat');
    expect(s.suddenDeath).toBe(true);
    for (let r = 0; r < 5; r++) s = passRound(s);
    expect(s.phase).toBe('combat');
    s = structuredClone(s);
    find(s, 'e').position = { x: 100, y: 0 };
    s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(s.result).toEqual({ winner: 'player', reason: 'knockout' });
  });
  it('energy share counts knocked-out casters as empty', () => {
    const s = structuredClone(duel());
    find(s, 'e').knockedOut = 'offTile';
    expect(energyShare(s, 'enemy')).toBe(0);
    expect(energyShare(s, 'player')).toBe(1);
  });
  it('actions after the end are refused', () => {
    let s = ok(duel(), { type: 'beginCombat' });
    s = structuredClone(s);
    find(s, 'e').energy = 0;
    s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(s.phase).toBe('over');
    expect(step(s, { type: 'pass', casterId: 'p' }).ok).toBe(false);
  });
});

describe('knockouts', () => {
  it('the tile edge is the line', () => {
    const tile = { width: 10, depth: 6 };
    expect(isOffTile(tile, { x: 5, y: 0 })).toBe(false);
    expect(isOffTile(tile, { x: 5.01, y: 0 })).toBe(true);
    expect(isOffTile(tile, { x: 0, y: -3.01 })).toBe(true);
  });
  it('an air push off the edge is a knockout', () => {
    let s = createEncounter({
      seed: 3,
      tile: { width: 24, depth: 16 },
      casters: [
        { id: 'p', name: 'P', side: 'player', stats: { stores: 5, fitness: 5, mind: 5 }, position: { x: 0, y: 0 } },
        { id: 'e', name: 'E', side: 'enemy', stats: { stores: 5, fitness: 5, mind: 5 }, position: { x: 11, y: 0 } },
      ],
      objects: [],
    });
    s = ok(s, { type: 'beginCombat' });
    if (currentActor(s)!.id !== 'p') s = ok(s, { type: 'pass', casterId: 'e' });
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push'], params: { power: 1, aimAt: 'e' } });
    expect(find(s, 'e').knockedOut).toBe('offTile');
    expect(s.result).toEqual({ winner: 'player', reason: 'knockout' });
  });
  it('lethal encounters log a death on collapse', () => {
    let s = ok(duel({ lethal: true }), { type: 'beginCombat' });
    s = structuredClone(s);
    find(s, 'e').energy = 0;
    s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(s.log.some((l) => l.text.includes('dies'))).toBe(true);
  });
});
