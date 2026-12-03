/**
 * Mind duels (spec 7.4) and breaking a mind (spec 6.2): both stake at once, the higher
 * strength wins, both pay, the loser's intent is laid bare, and a learned win breaks the mind.
 */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  brokenMinds, createEncounter, currentActor, drawProblem, duelProblem, duelStrength, guard, knownLayers, lowLine, mindDeathChance,
  previewCast, step, type Action, type Encounter,
} from '../../src/engine';

const D = TUNING.duel;

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));

/** The player's turn, standing at arm's length from the Wildcaster on his own bank. */
function faceToFace(seed = SAMPLE_ENCOUNTER.seed, canBreak = false): Encounter {
  const setup = { ...SAMPLE_ENCOUNTER, seed, rounds: 10, casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.id === 'player' ? { ...c, canBreak } : c)) };
  let s = ok(createEncounter(setup), { type: 'beginCombat' });
  while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s = structuredClone(s);
  const w = mage(s, 'wild');
  mage(s, 'player').position = { x: w.position.x - 1.5, y: w.position.y };
  return s;
}
const duel = (commit: number, targetId = 'wild'): Action => ({ type: 'duel', casterId: 'player', targetId, commit });

describe('starting a duel', () => {
  it('needs arm\'s reach, sight, a living enemy and a stake', () => {
    const s = faceToFace();
    expect(duelProblem(s, mage(s, 'player'), 'wild')).toBeNull();
    expect(duelProblem(s, mage(s, 'player'), 'add')).toMatch(/Too far/);
    expect(duelProblem(s, mage(s, 'player'), 'player')).toMatch(/own mind/);
    expect(step(s, duel(0)).ok).toBe(false);
    const fogged = structuredClone(s);
    fogged.clouds.push({ id: 'fog-1', kind: 'fog', position: { x: (mage(s, 'player').position.x + mage(s, 'wild').position.x) / 2, y: mage(s, 'wild').position.y }, radius: 1, rounds: 3 });
    expect(duelProblem(fogged, mage(fogged, 'player'), 'wild')).toMatch(/cannot see/);
  });

  it('strength is the stake plus Guard, on one scale', () => {
    const s = faceToFace();
    const me = mage(s, 'player');
    expect(duelStrength(me, 0)).toBe(guard(me));
    expect(duelStrength(me, D.joulesPerStrength * 10)).toBeCloseTo(guard(me) + 10, 6);
  });
});

describe('the duel itself', () => {
  it('a big stake wins: both pay, the loser\'s intent shows on the timeline, and the turn is spent', () => {
    const s0 = faceToFace();
    const stake = 1_500_000; // 15 vael: more than the Wildcaster can spare
    const before = mage(s0, 'wild').energy;
    const s = ok(s0, duel(stake));
    const me = mage(s, 'player');
    expect(me.energy).toBeLessThanOrEqual(mage(s0, 'player').energy - stake + 1e-6);
    expect(mage(s, 'wild').energy).toBeLessThan(before); // the hidden stake was paid
    expect(mage(s, 'wild').energy).toBeGreaterThanOrEqual(lowLine(mage(s, 'wild')) - 1e-6); // and never below the low line
    expect(knownLayers(s, 'player', 'wild').has('intent')).toBe(true);
    expect(said(s, "Wildcaster's mind gives")).toBe(true);
    expect(s.events.some((e) => e.type === 'duel' && e.winner === 'player')).toBe(true);
    expect(currentActor(s)?.id).not.toBe('player');
    // Not learned yet: no break.
    expect(mage(s, 'wild').broken).toBeUndefined();
    expect(s.events.some((e) => e.type === 'break')).toBe(false);
  });

  it('a tiny stake loses: the Wildcaster reads the player instead, and nothing breaks', () => {
    const s0 = faceToFace(5, true);
    const s = ok(s0, duel(1_000));
    expect(s.events.find((e) => e.type === 'duel')?.winner).toBe('wild');
    expect(knownLayers(s, 'player', 'wild').has('intent')).toBe(false);
    expect(said(s, "Wren's mind gives")).toBe(true);
    expect(mage(s, 'wild').broken).toBeUndefined();
    expect(mage(s, 'player').broken).toBeUndefined(); // enemies have not learned to break minds
  });

  it('the enemy\'s stake is a hidden, seeded roll: same seed, same duel', () => {
    const a = ok(faceToFace(3), duel(400_000));
    const b = ok(faceToFace(3), duel(400_000));
    expect(mage(a, 'wild').energy).toBe(mage(b, 'wild').energy);
    const c = ok(faceToFace(4), duel(400_000));
    expect(mage(c, 'wild').energy).not.toBe(mage(a, 'wild').energy);
  });

  it('a stake never triggers Quick Recovery', () => {
    const s0 = faceToFace();
    const stake = mage(s0, 'player').maxEnergy * 0.3;
    const s = ok(s0, duel(stake));
    expect(said(s, 'Quick Recovery')).toBe(false);
    expect(mage(s, 'player').energy).toBeCloseTo(mage(s0, 'player').energy - stake, 0);
  });
});

describe('breaking a mind', () => {
  it('a learned win breaks the loser for a few turns; their energy pays for spells; a draw may finish them', () => {
    const s0 = faceToFace(SAMPLE_ENCOUNTER.seed, true);
    let s = ok(s0, duel(1_500_000));
    const wild = mage(s, 'wild');
    expect(wild.broken).toEqual({ by: 'player', turnsLeft: D.breakTurns });
    expect(s.events.some((e) => e.type === 'break' && e.id === 'wild')).toBe(true);
    expect(brokenMinds(s, mage(s, 'player')).map((c) => c.id)).toEqual(['wild']);
    // Round to the player's next turn: the break ticks once at its start.
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(mage(s, 'wild').broken?.turnsLeft).toBe(D.breakTurns - 1);
    expect(drawProblem(s, mage(s, 'player'), 'wild')).toBeNull();
    expect(drawProblem(s, mage(s, 'add'), 'wild')).toMatch(/not open/);

    // Pay for a spell from the broken mind: the body pays nothing, the Wildcaster pays, the debt jumps.
    const body = mage(s, 'player').energy;
    const cast: Action = { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 0.4, targetIds: ['rock-1'], aimAt: 'add', drawFrom: 'wild' } };
    const p = previewCast(s, 'player', cast.runes, cast.params);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.draw?.id).toBe('wild');
    expect(p.draw?.deathChance).toBeCloseTo(mindDeathChance(mage(s, 'wild'), p.draw!.amount), 6);
    const debtBefore = s.lifeDebt;
    s = ok(s, cast);
    expect(mage(s, 'player').energy).toBeGreaterThanOrEqual(body - 1e-6);
    const drawEvent = s.events.find((e) => e.type === 'draw');
    expect(drawEvent?.type === 'draw' && drawEvent.id === 'wild' && drawEvent.amount).toBeCloseTo(p.price.total, 0);
    expect(s.lifeDebt).toBeGreaterThanOrEqual(debtBefore + D.debtPerPersonDraw);
    expect(said(s, "from Wildcaster's broken mind")).toBe(true);
  });

  it('draining a broken mind to zero knocks the mage out, and the break wears off on its own', () => {
    let s = ok(faceToFace(SAMPLE_ENCOUNTER.seed, true), duel(1_500_000));
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    s = structuredClone(s);
    mage(s, 'wild').energy = 1_000; // nearly spent: any spell drains him dry
    s = ok(s, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 1, targetIds: ['rock-1'], aimAt: 'add', drawFrom: 'wild' } });
    expect(mage(s, 'wild').knockedOut).toBe('collapse');
    expect(drawProblem(s, mage(s, 'player'), 'wild')).toMatch(/nothing left|not open/);

    // Elsewhere: an untouched break wears off after breakTurns of the breaker's turns.
    let t = ok(faceToFace(7, true), duel(1_500_000));
    expect(mage(t, 'wild').broken).toBeDefined();
    for (let turns = 0; turns < D.breakTurns; turns++) {
      while (currentActor(t)!.id !== 'player') t = ok(t, { type: 'pass', casterId: currentActor(t)!.id });
      if (turns < D.breakTurns - 1) t = ok(t, { type: 'pass', casterId: 'player' });
    }
    expect(mage(t, 'wild').broken).toBeUndefined();
    expect(said(t, 'mind closes again')).toBe(true);
    expect(duelProblem(t, mage(t, 'player'), 'wild')).toBeNull();
  });
});
