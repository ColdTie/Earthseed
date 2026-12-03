import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../../src/data/materials';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import { createEncounter, currentActor, previewCast, step, thermalCost, toVael, vael, type Encounter } from '../../src/engine';

/** DIRECTION.md anchors. Tuning may move; these stay. */
function playerTurn(): Encounter {
  let s = createEncounter(SAMPLE_ENCOUNTER);
  const r = step(s, { type: 'beginCombat' });
  if (!r.ok) throw new Error(r.error);
  s = r.state;
  for (let k = 0; k < 6 && currentActor(s)!.id !== 'player'; k++) {
    const p = step(s, { type: 'pass', casterId: currentActor(s)!.id });
    if (!p.ok) throw new Error(p.error);
    s = p.state;
  }
  return s;
}

describe('vael anchors', () => {
  it('1 vael is 0.1 MJ and the display never shows joules', () => {
    expect(TUNING.energy.joulesPerVael).toBe(100_000);
    expect(vael(100_000)).toBe('1.0 vael');
    expect(vael(8_000_000)).toBe('80 vael');
    expect(vael(30_000)).toBe('0.30 vael');
    expect(vael(-250_000)).toBe('-2.5 vael');
  });
  it('the player holds about 80 vael', () => {
    const s = playerTurn();
    expect(toVael(s.casters.find((c) => c.id === 'player')!.maxEnergy)).toBeCloseTo(80, 0);
  });
  it('a thrown rock costs about 0.3 vael', () => {
    const s = playerTurn();
    const pv = previewCast(s, 'player', ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    expect(pv.ok).toBe(true);
    const cost = pv.ok ? toVael(pv.price.total) : 0;
    expect(cost).toBeGreaterThan(0.2);
    expect(cost).toBeLessThan(0.5);
  });
  it('freezing a strip of river (a 90 kg skin of water) costs about 25 vael', () => {
    const s = playerTurn();
    const player = s.casters.find((c) => c.id === 'player')!;
    const physics = thermalCost(MATERIALS.water!, 90, 8, -2) * TUNING.physics.heatScale;
    const waste = TUNING.waste.base;
    const cost = toVael(physics * waste * 1.2); // a few metres away
    expect(cost).toBeGreaterThan(18);
    expect(cost).toBeLessThan(32);
    expect(cost).toBeLessThan(toVael(player.maxEnergy) / 2);
  });
  it('boiling a kettle of the rain barrel for steam costs about 10 vael', () => {
    const physics = thermalCost(MATERIALS.water!, 4, 8, 105) * TUNING.physics.heatScale;
    const cost = toVael(physics * TUNING.waste.base * 1.3);
    expect(cost).toBeGreaterThan(6);
    expect(cost).toBeLessThan(14);
  });
});
