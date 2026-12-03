/**
 * Wards as rules, in play: every hole in spec 5 is a way to land a hit.
 * The log names the rule that held, so the player learns the sentence.
 */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  carryCost, createEncounter, currentActor, previewCast, step, targetCandidates, type Action, type Encounter, type WardType,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;

/** The village in combat on the player's turn, with `wild` warded as asked and nobody else warded. */
function village(wildWards: WardType[] = [], mutate?: (s: Encounter) => void): Encounter {
  let s = ok(createEncounter(SAMPLE_ENCOUNTER), { type: 'beginCombat' });
  for (let k = 0; k < 6 && currentActor(s)!.id !== 'player'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s = structuredClone(s);
  mage(s, 'wild').wards = wildWards.map((type, k) => ({ id: `w${k}`, type, pool: 1_000_000, source: { kind: 'caster' as const }, broken: false }));
  mutate?.(s);
  return s;
}
const cast = (s: Encounter, runes: string[], params: Parameters<typeof previewCast>[3], casterId = 'player') =>
  ok(s, { type: 'cast', casterId, runes, params });
const pool = (s: Encounter, id: string, k = 0) => mage(s, id).wards[k]!.pool;
const FULL = 1_000_000;

describe('the thrown ward', () => {
  it('stops a thrown rock, and the log quotes the rule', () => {
    const s = cast(village(['thrown']), ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    expect(pool(s, 'wild')).toBeLessThan(FULL);
    expect(s.log.some((l) => l.text.includes('"Nothing thrown touches me" holds'))).toBe(true);
    expect(s.events.some((e) => e.type === 'ward' && e.held && e.rule === 'Nothing thrown touches me.')).toBe(true);
  });
  it('a falling tree is not thrown: it lands, and the log says which rule it got past', () => {
    const s0 = village(['thrown'], (x) => { mage(x, 'wild').position = { x: 8.3, y: 0.5 }; });
    const s = cast(s0, ['push', 'wood'], { power: 0.5, targetIds: ['tree-2'], aimAt: 'wild' });
    expect(pool(s, 'wild')).toBe(FULL);
    expect(s.harm.player).toBeGreaterThan(0);
    expect(s.log.some((l) => l.text.includes('past "Nothing thrown touches me"'))).toBe(true);
  });
  it('a blade is not thrown either', () => {
    const s0 = village(['thrown'], (x) => { mage(x, 'wild').position = { x: -5, y: 0.5 }; });
    const s = ok(s0, { type: 'strike', casterId: 'player', targetId: 'wild' });
    expect(pool(s, 'wild')).toBe(FULL);
    expect(s.harm.player).toBeCloseTo(TUNING.sword.damage * TUNING.hits.energyFactor);
  });
});

describe('lifting over an aim and letting go (the DIRECTION example)', () => {
  it('a lift can be aimed: the load hangs over the aim and carrying it there costs extra', () => {
    const s0 = village();
    expect(targetCandidates(s0, 'player', ['lift', 'stone']).aims).toContain('wild');
    const plain = previewCast(s0, 'player', ['lift', 'stone'], { power: 0.5, targetIds: ['rock-1'] });
    const over = previewCast(s0, 'player', ['lift', 'stone'], { power: 0.5, targetIds: ['rock-1'], aimAt: 'wild' });
    expect(plain.ok && over.ok && over.price.physics).toBeGreaterThan(plain.ok ? plain.price.physics : Infinity);
    expect(carryCost(15, 10)).toBeCloseTo(15 * TUNING.physics.gravity * 10 * TUNING.physics.carryFactor);
    const s = cast(s0, ['lift', 'stone'], { power: 0.5, targetIds: ['rock-1'], aimAt: 'wild' });
    expect(obj(s, 'rock-1').position).toEqual(mage(s, 'wild').position);
    expect(obj(s, 'rock-1').height).toBeGreaterThan(0);
    expect(s.log.some((l) => l.text.includes('hangs over Wildcaster'))).toBe(true);
  });
  it('releasing drops the rock on whoever stands beneath: a dropped hit, which the thrown ward does not stop', () => {
    let s = cast(village(['thrown']), ['lift', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    const hold = mage(s, 'player').sustained[0]!;
    // Back to the player's turn: the Wildcaster stays put (passes).
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    const harm = s.harm.player;
    s = ok(s, { type: 'release', casterId: 'player', sustainedId: hold.id });
    expect(obj(s, 'rock-1').height).toBe(0);
    expect(s.harm.player).toBeGreaterThan(harm);
    expect(pool(s, 'wild')).toBe(FULL);
    expect(s.log.some((l) => l.text.includes('The falling small rock hits Wildcaster'))).toBe(true);
    expect(s.events.some((e) => e.type === 'drop' && e.onto === 'wild')).toBe(true);
  });
  it('the solid ward catches a dropped rock, but not dropped water, which drenches instead', () => {
    let s = cast(village(['solid']), ['lift', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    let hold = mage(s, 'player').sustained[0]!;
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    s = ok(s, { type: 'release', casterId: 'player', sustainedId: hold.id });
    expect(pool(s, 'wild')).toBeLessThan(FULL);

    // Now the rain barrel: water is not solid.
    let w = cast(village(['solid', 'thrown']), ['lift', 'water'], { power: 1, targetIds: ['barrel-1'], aimAt: 'wild' });
    hold = mage(w, 'player').sustained[0]!;
    while (currentActor(w)!.id !== 'player') w = ok(w, { type: 'pass', casterId: currentActor(w)!.id });
    w = ok(w, { type: 'release', casterId: 'player', sustainedId: hold.id });
    expect(pool(w, 'wild', 0)).toBe(FULL);
    expect(pool(w, 'wild', 1)).toBe(FULL);
    expect(mage(w, 'wild').soakedTurns).toBe(TUNING.world.soakedTurns);
    expect(w.log.some((l) => l.text.includes('Wildcaster is drenched'))).toBe(true);
  });
  it('a load dropped where nobody stands just lands', () => {
    let s = cast(village(), ['lift', 'stone'], { power: 1, targetIds: ['rock-1'] });
    const hold = mage(s, 'player').sustained[0]!;
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    s = ok(s, { type: 'release', casterId: 'player', sustainedId: hold.id });
    expect(s.log.some((l) => l.text.includes('drops to the ground'))).toBe(true);
  });
  it('collapsing while holding a load over someone drops it on them', () => {
    let s = cast(village(), ['lift', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    s = structuredClone(s);
    const p = mage(s, 'player');
    p.energy = 1;
    p.sustained[0]!.upkeep = 1e9;
    while (s.phase === 'combat' && currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(mage(s, 'player').knockedOut).toBe('collapse');
    expect(obj(s, 'rock-1').heldBy).toBeNull();
    expect(s.log.some((l) => l.text.includes('The falling small rock hits Wildcaster'))).toBe(true);
  });
});

describe('heat, cold, body and wind', () => {
  it('a heat ward takes a heated torc; a cold ward lets the heat through', () => {
    const hot = cast(village(['heat']), ['heat', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(pool(hot, 'wild')).toBeLessThan(FULL);
    expect(hot.log.some((l) => l.text.includes('"No heat touches my skin" holds'))).toBe(true);
    const cold = cast(village(['cold']), ['heat', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(pool(cold, 'wild')).toBe(FULL);
    expect(cold.harm.player).toBeGreaterThan(0);
  });
  it('a cold ward takes a chilled torc; the elemental ward takes either', () => {
    const c = cast(village(['cold']), ['cool', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(pool(c, 'wild')).toBeLessThan(FULL);
    const e = cast(village(['elemental']), ['cool', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(pool(e, 'wild')).toBeLessThan(FULL);
  });
  it('the wind ward answers the air push; the body ward does not', () => {
    const start = mage(village(), 'wild').position;
    const windy = cast(village(['wind']), ['push'], { power: 0.6, aimAt: 'wild' });
    expect(mage(windy, 'wild').position).toEqual(start);
    expect(pool(windy, 'wild')).toBeLessThan(FULL);
    expect(windy.log.some((l) => l.text.includes('"No wind moves me" holds'))).toBe(true);
    const body = cast(village(['body']), ['push'], { power: 0.6, aimAt: 'wild' });
    expect(mage(body, 'wild').position).not.toEqual(start);
    expect(pool(body, 'wild')).toBe(FULL);
  });
  it('a solid ward does not slow the wind, and a rock still gets past a wind ward', () => {
    const start = mage(village(), 'wild').position;
    const s = cast(village(['solid']), ['push'], { power: 0.6, aimAt: 'wild' });
    expect(mage(s, 'wild').position).not.toEqual(start);
    const r = cast(village(['wind']), ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    expect(pool(r, 'wild')).toBe(FULL);
    expect(r.harm.player).toBeGreaterThan(0);
  });
});

describe('ward weight by rule', () => {
  it('thrown, solid, body and wind wards slow regen; heat, cold and elemental wards lower Guard', async () => {
    const { regenWeight, guardWeight } = await import('../../src/engine');
    const physical = village(['thrown', 'solid', 'body', 'wind']);
    const elemental = village(['heat', 'cold', 'elemental']);
    expect(regenWeight(mage(physical, 'wild'))).toBeGreaterThan(0);
    expect(guardWeight(mage(physical, 'wild'))).toBe(0);
    expect(regenWeight(mage(elemental, 'wild'))).toBe(0);
    expect(guardWeight(mage(elemental, 'wild'))).toBeGreaterThan(0);
  });
});
