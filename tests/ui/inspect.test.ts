import { describe, expect, it } from 'vitest';
import { BURNING_VILLAGE } from '../../src/data/scenarios/burningVillage';
import { createEncounter, ignite } from '../../src/engine';
import { describeThing } from '../../src/ui/inspect';

const fresh = () => createEncounter(BURNING_VILLAGE);
const obj = (s: ReturnType<typeof fresh>, id: string) => s.objects.find((o) => o.id === id)!;

describe('hover card', () => {
  it('the player sees their own energy; an enemy shows only what is visible', () => {
    const s = fresh();
    expect(describeThing(s, 'player', 'player')).toMatch(/^Wren · [\d.]+ vael of [\d.]+ vael$/);
    s.casters.find((c) => c.id === 'wild')!.wards.push({ id: 'w', type: 'object', pool: 1, source: { kind: 'caster' }, broken: false } as never);
    const foe = describeThing(s, 'wild', 'player')!;
    expect(foe).toBe('Wildcaster · wards: object');
    expect(foe).not.toMatch(/vael/);
  });
  it('a burning bridge says so; a cold river strip shows its temperature', () => {
    const s = fresh();
    ignite(s, obj(s, 'bridge'), 'wild');
    expect(describeThing(s, 'bridge', 'player')).toMatch(/^wooden bridge · burning, \d+ °C/);
    expect(describeThing(s, 'river-4', 'player')).toBe('river · 8 °C');
  });
  it('frozen river reads as ice; a hot bridge warns where it catches', () => {
    const s = fresh();
    obj(s, 'river-4').temperature = -5;
    expect(describeThing(s, 'river-4', 'player')).toBe('river ice · −5 °C');
    obj(s, 'bridge').temperature = 200;
    expect(describeThing(s, 'bridge', 'player')).toMatch(/200 °C · catches at \d+ °C/);
  });
  it('held things say how high; burnt things are gone; unknown ids give nothing', () => {
    const s = fresh();
    obj(s, 'boulder-1').height = 3.3;
    expect(describeThing(s, 'boulder-1', 'player')).toMatch(/held 3\.3 m up/);
    obj(s, 'bridge').destroyed = true;
    expect(describeThing(s, 'bridge', 'player')).toBe('wooden bridge · burnt away');
    expect(describeThing(s, 'nope', 'player')).toBeNull();
    expect(describeThing(fresh(), 'bridge', 'player')).toBe("wooden bridge · 12 °C · can't be moved");
  });
});
