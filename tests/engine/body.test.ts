import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { BURNING_VILLAGE } from '../../src/data/scenarios/burningVillage';
import { createEncounter, currentActor, onBody, previewCast, regenFor, step, type Action, type Encounter } from '../../src/engine';

const B = TUNING.body;

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The burning village on the player's turn, no grass or fire. */
function village(): Encounter {
  let s = ok(createEncounter(BURNING_VILLAGE), { type: 'beginCombat' });
  for (let k = 0; k < 4 && currentActor(s)!.id !== 'player'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s.objects = s.objects.filter((o) => o.kind !== 'grass');
  for (const o of s.objects) delete o.burning;
  s.clouds = [];
  return s;
}

const me = (s: Encounter) => s.casters.find((c) => c.id === 'player')!;
const price = (s: Encounter, runes: string[], params: Parameters<typeof previewCast>[3]) => {
  const pv = previewCast(s, 'player', runes, params);
  if (!pv.ok) throw new Error(pv.error);
  return pv.price;
};
const LIFT: [string[], Parameters<typeof previewCast>[3]] = [['lift', 'stone'], { power: 0.5, targetIds: ['boulder-1'] }];
const FREEZE: [string[], Parameters<typeof previewCast>[3]] = [['cool', 'water'], { power: 0.2, targetIds: ['river-4'] }];

describe('the body curve', () => {
  it('is off unless a scenario turns it on: price is physics × distance × waste', () => {
    const s = village();
    s.rules = { ...s.rules, bodyCurve: undefined, fatigue: undefined, strain: undefined };
    const p = price(s, ...LIFT);
    expect(p.total).toBeCloseTo(p.raw);
    expect(p.fatigue).toBe(1);
    expect(p.strain).toBe(1);
  });
  it('costs anchor × (raw / anchor)^exponent', () => {
    const p = price(village(), ...LIFT);
    expect(p.total).toBeCloseTo(B.curve.anchor * Math.pow(p.raw / B.curve.anchor, B.curve.exponent));
  });
  it('keeps the order: a bigger spell still costs more, but the gap shrinks', () => {
    const s = village();
    const small = price(s, ...LIFT);
    const big = price(s, ...FREEZE);
    expect(big.raw).toBeGreaterThan(small.raw);
    expect(big.total).toBeGreaterThan(small.total);
    expect(big.total / small.total).toBeLessThan(big.raw / small.raw);
  });
  it('a useful spell costs a felt share of the body (5–40%)', () => {
    const s = village();
    for (const spell of [LIFT, FREEZE]) {
      const share = price(s, ...spell).total / me(s).maxEnergy;
      expect(share).toBeGreaterThan(0.05);
      expect(share).toBeLessThan(0.4);
    }
  });
  it('wards are not curved: their strength is their price', () => {
    const s = village();
    s.rules = { ...s.rules, fatigue: undefined };
    const p = price(s, ['block'], { power: 0.5, wardType: 'object' });
    expect(p.total).toBeCloseTo(p.raw);
  });
});

describe('fatigue', () => {
  it('a tired caster pays more: × (1 + fatigue × share spent)', () => {
    const s = village();
    const fresh = price(s, ...LIFT).total;
    me(s).energy = me(s).maxEnergy / 2;
    const tired = price(s, ...LIFT);
    expect(tired.fatigue).toBeCloseTo(1 + B.fatigue * 0.5);
    expect(tired.total).toBeCloseTo(fresh * tired.fatigue);
  });
});

describe('acting again in a turn', () => {
  it('a cast does not end the player turn; pass ends it', () => {
    let s = village();
    s = ok(s, { type: 'cast', casterId: 'player', runes: LIFT[0], params: LIFT[1] });
    expect(currentActor(s)!.id).toBe('player');
    s = ok(s, { type: 'pass', casterId: 'player' });
    expect(currentActor(s)!.id).not.toBe('player');
    expect(s.log.some((l) => l.text === 'Wren ends the turn.')).toBe(true);
  });
  it('each further action strains more (×1.5, ×2, then ×3), and a new turn starts fresh', () => {
    let s = village();
    s.rules = { ...s.rules, fatigue: undefined };
    const first = price(s, ...FREEZE).total;
    const strains: number[] = [];
    for (let k = 0; k < 4; k++) {
      const p = price(s, ...FREEZE);
      strains.push(p.strain);
      expect(p.total).toBeCloseTo(first * p.strain);
      s = ok(s, { type: 'cast', casterId: 'player', runes: ['heat', 'stone'], params: { power: 0, targetIds: ['rock-1'] } });
    }
    expect(strains).toEqual([1, 1.5, 2, 3]);
    s = ok(s, { type: 'pass', casterId: 'player' });
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(price(s, ...FREEZE).strain).toBe(1);
  });
  it('a thing lifted this turn can only fall on the next: no instant lift and drop', () => {
    let s = village();
    s = ok(s, { type: 'cast', casterId: 'player', runes: LIFT[0], params: LIFT[1] });
    const held = me(s).sustained[0]!;
    expect(step(s, { type: 'release', casterId: 'player', sustainedId: held.id })).toEqual({ ok: false, error: 'It has only just risen: you can let it fall on your next turn.' });
  });
  it('releasing a held spell is free of strain and does not end the turn', () => {
    let s = village();
    s = ok(s, { type: 'cast', casterId: 'player', runes: LIFT[0], params: LIFT[1] });
    s = ok(s, { type: 'pass', casterId: 'player' });
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    s = ok(s, { type: 'release', casterId: 'player', sustainedId: me(s).sustained[0]!.id });
    expect(currentActor(s)!.id).toBe('player');
    expect(price(s, ...FREEZE).strain).toBe(B.strain[0]);
  });
  it('the enemy still acts once and ends its turn', () => {
    let s = village();
    s = ok(s, { type: 'pass', casterId: 'player' });
    const wild = currentActor(s)!;
    expect(wild.id).toBe('wild');
    s = ok(s, { type: 'cast', casterId: 'wild', runes: ['heat', 'stone'], params: { power: 0, targetIds: ['rock-2'] } });
    expect(currentActor(s)?.id).not.toBe('wild');
  });
  it('can overcast into collapse: strain makes the last spell the dangerous one', () => {
    let s = village();
    me(s).energy = 12 * 100_000;
    s = ok(s, { type: 'cast', casterId: 'player', runes: LIFT[0], params: LIFT[1] });
    const pv = previewCast(s, 'player', ...FREEZE);
    expect(pv.ok && pv.collapses).toBe(true);
  });
});

describe('harm on the body', () => {
  it('a hit goes through the same curve as a spell, so a thrown rock weighs about what it cost', () => {
    const s = village();
    const pv = previewCast(s, 'player', ['push', 'stone'], { power: 0.6, targetIds: ['rock-1'], aimAt: 'wild' });
    if (!pv.ok) throw new Error(pv.error);
    const harm = pv.wardLoss['wild']! + (s.casters.find((c) => c.id === 'wild')!.energy - pv.energies['wild']!);
    expect(harm).toBeGreaterThan(pv.price.total * 0.25);
  });
  it('onBody is the curve itself, and the identity when it is off', () => {
    const s = village();
    expect(onBody(s, B.curve.anchor)).toBeCloseTo(B.curve.anchor);
    expect(onBody(s, B.curve.anchor / 100)).toBeGreaterThan(B.curve.anchor / 100);
    s.rules = { ...s.rules, bodyCurve: undefined };
    expect(onBody(s, 1234)).toBe(1234);
  });
});

describe('regen', () => {
  it('a scenario can scale regen down so energy is a budget for the whole crisis', () => {
    const s = village();
    const full = regenFor(me(s));
    expect(regenFor(me(s), s.rules)).toBeCloseTo(full * B.regenScale);
    expect(regenFor(me(s), s.rules) / me(s).maxEnergy).toBeLessThan(0.03);
  });
});
