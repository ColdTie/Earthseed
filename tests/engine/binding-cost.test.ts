import { describe, expect, it } from 'vitest';
import { RUNE_REGISTRY } from '../../src/data/runes';
import { TUNING } from '../../src/data/tuning';
import {
  bindTargets, distance, distanceMultiplier, kineticCost, liftCost, parseSpell, priceSpell, thermalCost,
  wasteMultiplier, type ParsedSpell,
} from '../../src/engine';
import { MATERIALS } from '../../src/data/materials';
import { duel } from './helpers';

function spell(ids: string[]): ParsedSpell {
  const r = parseSpell(ids, RUNE_REGISTRY);
  if (!r.ok) throw new Error('bad spell');
  return r.spell;
}

describe('binding', () => {
  it('a vague spell takes the broadest reading: every match in range', () => {
    const s = duel();
    const p = s.casters[0]!;
    const r = bindTargets(s, p, spell(['heat', 'water']));
    expect(r.ok && r.targets.map((t) => (t.kind === 'object' ? t.object.id : '')).sort()).toEqual(['cup', 'puddle']);
  });
  it('an aimed spell hits only the chosen object', () => {
    const s = duel();
    const r = bindTargets(s, s.casters[0]!, spell(['heat', 'water']), ['cup']);
    expect(r.ok && r.targets.length).toBe(1);
  });
  it('out-of-range things are ignored', () => {
    const s = duel();
    s.objects.push({ id: 'far', kind: 'water', material: 'water', mass: 1, temperature: 5, position: { x: 100, y: 0 }, height: 0, speed: 0, heldBy: null });
    const r = bindTargets(s, s.casters[0]!, spell(['heat', 'water']));
    expect(r.ok && r.targets.some((t) => t.kind === 'object' && t.object.id === 'far')).toBe(false);
    expect(bindTargets(s, s.casters[0]!, spell(['heat', 'water']), ['far']).ok).toBe(false);
  });
  it('rejects a target of the wrong kind', () => {
    const s = duel();
    expect(bindTargets(s, s.casters[0]!, spell(['heat', 'water']), ['rock']).ok).toBe(false);
  });
  it('no matches in range is an error', () => {
    const s = duel({ objects: [] });
    expect(bindTargets(s, s.casters[0]!, spell(['lift', 'stone'])).ok).toBe(false);
  });
});

describe('cost', () => {
  it('physics × distance × waste', () => {
    const s = duel();
    const p = s.casters[0]!;
    const rock = s.objects.find((o) => o.id === 'rock')!;
    const bound = bindTargets(s, p, spell(['lift', 'stone']), ['rock']);
    if (!bound.ok) throw new Error();
    const price = priceSpell(s, p, spell(['lift', 'stone']), bound.targets, { power: 1 });
    const physics = liftCost(10, 6);
    expect(price.physics).toBeCloseTo(physics);
    expect(price.total).toBeCloseTo(physics * distanceMultiplier(distance(p.position, rock.position)) * wasteMultiplier(p));
  });
  it('stacked verbs add up in order (heat then heat sees the new temperature)', () => {
    const s = duel();
    const p = s.casters[0]!;
    const sp = spell(['heat', 'heat', 'water']);
    const bound = bindTargets(s, p, sp, ['cup']);
    if (!bound.ok) throw new Error();
    // power 1 = +300 °C per verb: 5 → 305 → 605, crossing boiling once.
    const price = priceSpell(s, p, sp, bound.targets, { power: 1 });
    const expected = thermalCost(MATERIALS.water!, 0.2, 5, 305) + thermalCost(MATERIALS.water!, 0.2, 305, 605);
    expect(price.physics).toBeCloseTo(expected * TUNING.physics.heatScale);
    expect(price.lines.map((l) => l.verb)).toEqual(['heat', 'heat']);
  });
  it('heat push stone prices heating then throwing', () => {
    const s = duel();
    const p = s.casters[0]!;
    const sp = spell(['heat', 'push', 'stone']);
    const bound = bindTargets(s, p, sp, ['rock']);
    if (!bound.ok) throw new Error();
    const price = priceSpell(s, p, sp, bound.targets, { power: 0 });
    expect(price.physics).toBeCloseTo(thermalCost(MATERIALS.stone!, 10, 10, 11) * TUNING.physics.heatScale + kineticCost(10, 2));
  });
  it('slowly adds a surcharge and spreads the cost', () => {
    const s = duel();
    const p = s.casters[0]!;
    const plain = spell(['lift', 'stone']);
    const slow = spell(['lift', 'stone', 'slowly']);
    const b = bindTargets(s, p, plain, ['boulder']);
    if (!b.ok) throw new Error();
    const a = priceSpell(s, p, plain, b.targets, { power: 0.5 });
    const z = priceSpell(s, p, slow, b.targets, { power: 0.5 });
    expect(z.total).toBeCloseTo(a.total * TUNING.spells.slowlySurcharge);
    expect(z.spread?.turns).toBe(TUNING.spells.slowlyTurns);
    expect(z.spread!.perTurn * z.spread!.turns).toBeCloseTo(z.total);
    expect(a.spread).toBeNull();
  });
  it('ward cost uses the ward setup waste, not the caster waste', () => {
    const s = duel();
    const price = priceSpell(s, s.casters[0]!, spell(['block']), [], { power: 0, wardType: 'object' });
    const block = RUNE_REGISTRY.get('block')!;
    expect(block.type === 'verb' && price.total).toBeCloseTo(block.type === 'verb' ? block.power.min * TUNING.wards.setupWaste : 0);
  });
});
