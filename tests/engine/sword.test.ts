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
const sword = (s: Encounter) => s.objects.find((o) => o.id === 'player-sword')!;
const gem = (s: Encounter) => mage(s, 'player').gems[0]!;
const heatSword: (power: number) => Action = (power) => ({ type: 'cast', casterId: 'wild', runes: ['heat', 'metal'], params: { power, targetIds: ['player-sword'] } });

describe('the runed sword', () => {
  it('its runes take an enemy heat spell; the pommel gem pays, not the wearer', () => {
    const s0 = turnOf('wild');
    const s = ok(s0, heatSword(0.3));
    expect(mage(s, 'player').energy).toBe(mage(s0, 'player').energy);
    expect(sword(s).temperature).toBe(sword(s0).temperature);
    expect(sword(s).wards![0]!.pool + gem(s).energy).toBeLessThan(sword(s0).wards![0]!.pool + gem(s0).energy);
    expect(s.log.some((l) => l.text.startsWith('The runes on the runed sword take the heat'))).toBe(true);
  });
  it('a full-power heat spell can overpower runes and gem together', () => {
    const s0 = turnOf('wild', (x) => {
      gem(x).energy = 1_000; // a gem nearly spent
    });
    const s = ok(s0, heatSword(1));
    expect(gem(s).energy).toBe(0);
    expect(mage(s, 'player').energy).toBeLessThan(mage(s0, 'player').energy);
  });
  it('with the gem empty and the heat rune broken, the heat gets through to the wearer', () => {
    const s0 = turnOf('wild', (x) => {
      gem(x).energy = 0;
      sword(x).wards![0]!.pool = 0;
    });
    const s = ok(s0, heatSword(1));
    expect(sword(s).wards![0]!.broken).toBe(true);
    expect(mage(s, 'player').energy).toBeLessThan(mage(s0, 'player').energy);
  });
  it('the runes are not wards on the wearer: no ward weight', () => {
    const s = turnOf('player');
    expect(mage(s, 'player').wards.every((w) => w.type === 'solid' || w.type === 'body' || w.type === 'elemental')).toBe(true);
    expect(mage(s, 'player').wards.length).toBe(0);
  });
  it('the sword cannot be thrown or lifted by anyone', () => {
    const s = turnOf('wild');
    expect(step(s, { type: 'cast', casterId: 'wild', runes: ['push', 'metal'], params: { power: 1, targetIds: ['player-sword'] } }).ok).toBe(false);
  });
});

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
  it('a solid ward stops the blade first', () => {
    const s0 = turnOf('player', (x) => {
      mage(x, 'wild').position = { x: -5, y: 0.5 };
      mage(x, 'wild').wards = [{ id: 'w', type: 'solid', pool: 1_000_000, source: { kind: 'caster' }, broken: false }];
    });
    const s = ok(s0, { type: 'strike', casterId: 'player', targetId: 'wild' });
    expect(mage(s, 'wild').energy).toBe(mage(s0, 'wild').energy);
    expect(mage(s, 'wild').wards[0]!.pool).toBeLessThan(1_000_000);
  });
  it('only a mage with a sword can strike', () => {
    const s = turnOf('wild', (x) => { mage(x, 'player').position = { x: 6.5, y: 1 }; });
    const r = step(s, { type: 'strike', casterId: 'wild', targetId: 'player' });
    expect(r.ok === false && r.error).toBe('No sword.');
  });
});
