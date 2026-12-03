import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import { createEncounter, currentActor, step, type Action, type Encounter } from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
function turnOf(id: string, mutate?: (s: Encounter) => void): Encounter {
  let s = ok(createEncounter(SAMPLE_ENCOUNTER), { type: 'beginCombat' });
  for (let k = 0; k < 6 && currentActor(s)!.id !== id; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  if (mutate) {
    s = structuredClone(s);
    mutate(s);
  }
  return s;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;

describe('sword strike', () => {
  it('needs you within reach', () => {
    const s = turnOf('player');
    const r = step(s, { type: 'strike', casterId: 'player', targetId: 'wild' });
    expect(r.ok === false && r.error).toContain('Too far');
  });
  it('costs a little body energy, hits like a rock, and ends the turn', () => {
    const s0 = turnOf('player', (x) => { mage(x, 'wild').position = { x: -5, y: 0.5 }; });
    const s = ok(s0, { type: 'strike', casterId: 'player', targetId: 'wild' });
    expect(mage(s, 'player').energy).toBeCloseTo(mage(s0, 'player').energy - TUNING.sword.cost);
    expect(s.harm.player).toBeCloseTo(TUNING.sword.damage * TUNING.hits.energyFactor);
    expect(currentActor(s)!.id).not.toBe('player');
    expect(s.harm.player).toBeGreaterThan(0);
  });
  it('an object ward stops the blade first', () => {
    const s0 = turnOf('player', (x) => {
      mage(x, 'wild').position = { x: -5, y: 0.5 };
      mage(x, 'wild').wards = [{ id: 'w', type: 'object', pool: 50_000, source: { kind: 'caster' }, broken: false }];
    });
    const s = ok(s0, { type: 'strike', casterId: 'player', targetId: 'wild' });
    expect(mage(s, 'wild').energy).toBe(mage(s0, 'wild').energy);
    expect(mage(s, 'wild').wards[0]!.pool).toBeLessThan(50_000);
  });
  it('only a mage with a sword can strike', () => {
    const s = turnOf('wild', (x) => { mage(x, 'player').position = { x: 6.5, y: 1 }; });
    const r = step(s, { type: 'strike', casterId: 'wild', targetId: 'player' });
    expect(r.ok === false && r.error).toBe('No sword.');
  });
});
