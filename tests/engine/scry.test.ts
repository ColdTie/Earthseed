import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  baseGuard, createEncounter, currentActor, guard, knownLayers, layersFor, scryCost, step, type Action, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
function playerTurn(seed = SAMPLE_ENCOUNTER.seed): Encounter {
  let s = ok(createEncounter({ ...SAMPLE_ENCOUNTER, seed }), { type: 'beginCombat' });
  for (let k = 0; k < 5 && currentActor(s)!.id !== 'player'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return s;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const scryA = (targetId: string, spend: number): Action => ({ type: 'scry', casterId: 'player', targetId, spend });

describe('scrying', () => {
  it('cost follows the target Guard', () => {
    const s = playerTurn();
    const wild = mage(s, 'wild');
    expect(scryCost(wild, 1)).toBeCloseTo(guard(wild) * TUNING.scry.joulesPerGuard);
    expect(scryCost(wild, 3)).toBeCloseTo(3 * scryCost(wild, 1));
  });
  it('each spend level reaches the right number of layers', () => {
    const wild = mage(playerTurn(), 'wild');
    const step1 = scryCost(wild, 1);
    expect(layersFor(wild, step1 * 0.99)).toBe(0);
    expect(layersFor(wild, step1)).toBe(1);
    expect(layersFor(wild, step1 * 2.5)).toBe(2);
    expect(layersFor(wild, step1 * 100)).toBe(TUNING.scry.layers);
  });
  it('an open (Drained) mind gives up more for the same spend', () => {
    const s = structuredClone(playerTurn());
    const wild = mage(s, 'wild');
    const spend = scryCost(wild, 1) * 1.5;
    const calm = layersFor(wild, spend);
    wild.energy = 1;
    expect(guard(wild)).toBeLessThan(baseGuard(wild));
    expect(layersFor(wild, spend)).toBeGreaterThan(calm);
  });
  it('the roll is seeded: same seed, same result', () => {
    const a = ok(playerTurn(9), scryA('wild', 14_000));
    const b = ok(playerTurn(9), scryA('wild', 14_000));
    expect(a.knowledge).toEqual(b.knowledge);
  });
  it('does not end the turn, costs the scryer, and is once per turn', () => {
    const s0 = playerTurn();
    const s = ok(s0, scryA('wild', 10_000));
    expect(currentActor(s)!.id).toBe('player');
    expect(mage(s, 'player').energy).toBeCloseTo(mage(s0, 'player').energy - 10_000);
    expect(step(s, scryA('add', 5_000)).ok).toBe(false);
    const next = ok(s, { type: 'pass', casterId: 'player' });
    expect(next.scried).toEqual(s.scried);
  });
  it('learning expires: energy after the round, intent once the mage acts', () => {
    let s = ok(playerTurn(), scryA('wild', 3_000_000));
    expect([...knownLayers(s, 'player', 'wild')].sort()).toEqual(['energy', 'intent', 'name', 'stats', 'wards']);
    s = ok(s, { type: 'pass', casterId: 'player' }); // Wildcaster's turn
    expect(knownLayers(s, 'player', 'wild').has('intent')).toBe(true);
    s = ok(s, { type: 'pass', casterId: 'wild' });
    expect(knownLayers(s, 'player', 'wild').has('intent')).toBe(false);
    while (s.round === 1) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    const k = knownLayers(s, 'player', 'wild');
    expect(k.has('energy')).toBe(false);
    expect(k.has('wards') && k.has('stats')).toBe(true);
  });
  it('cannot scry yourself or a fallen mage', () => {
    const s = playerTurn();
    expect(step(s, scryA('player', 5_000)).ok).toBe(false);
    const t = structuredClone(s);
    mage(t, 'wild').knockedOut = 'offTile';
    expect(step(t, scryA('wild', 5_000)).ok).toBe(false);
    expect(step(s, scryA('wild', 0)).ok).toBe(false);
  });
});
