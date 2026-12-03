import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { WARD_TYPES, WARDS } from '../../src/data/wards';
import { lowLine, resolveHit, step, wardBudget, wardRule, wardStops, type Caster, type WardType } from '../../src/engine';
import { caster, duel } from './helpers';

function warded(pool: number, type: WardType = 'solid'): Caster {
  const c = caster();
  c.wards.push({ id: 'w1', type, pool, source: { kind: 'caster' }, broken: false });
  return c;
}

describe('ward rules (spec 5)', () => {
  it('every ward is a sentence with a hole, defined in data', () => {
    for (const t of WARD_TYPES) {
      expect(WARDS[t].rule.endsWith('.')).toBe(true);
      expect(WARDS[t].holes.length).toBeGreaterThan(0);
      expect(wardRule(t)).toBe(WARDS[t].rule);
    }
  });
  it('"Nothing thrown touches me": stops a thrown rock, not a falling tree, a dropped load, a blade or water', () => {
    expect(wardStops('thrown', ['thrown', 'solid'])).toBe(true);
    expect(wardStops('thrown', ['falling', 'solid'])).toBe(false);
    expect(wardStops('thrown', ['dropped', 'solid'])).toBe(false);
    expect(wardStops('thrown', ['strike', 'solid'])).toBe(false);
    expect(wardStops('thrown', ['thrown', 'liquid'])).toBe(false);
  });
  it('"Nothing solid strikes me": stops thrown, falling, dropped and the blade; water, heat and wind go through', () => {
    expect(wardStops('solid', ['thrown', 'solid'])).toBe(true);
    expect(wardStops('solid', ['falling', 'solid'])).toBe(true);
    expect(wardStops('solid', ['dropped', 'solid'])).toBe(true);
    expect(wardStops('solid', ['strike', 'solid'])).toBe(true);
    expect(wardStops('solid', ['dropped', 'liquid'])).toBe(false);
    expect(wardStops('solid', 'heat')).toBe(false);
    expect(wardStops('solid', 'air')).toBe(false);
  });
  it('heat and cold wards each miss the other; the elemental ward takes both', () => {
    expect(wardStops('heat', 'heat')).toBe(true);
    expect(wardStops('heat', 'cold')).toBe(false);
    expect(wardStops('cold', 'cold')).toBe(true);
    expect(wardStops('cold', 'heat')).toBe(false);
    expect(wardStops('elemental', 'heat')).toBe(true);
    expect(wardStops('elemental', 'cold')).toBe(true);
    expect(wardStops('elemental', ['thrown', 'solid'])).toBe(false);
  });
  it('the body ward stops spells on the body, not thrown things or the air; only the wind ward answers the air', () => {
    expect(wardStops('body', 'body')).toBe(true);
    expect(wardStops('body', ['thrown', 'solid'])).toBe(false);
    expect(wardStops('body', 'air')).toBe(false);
    expect(wardStops('wind', 'air')).toBe(true);
    expect(wardStops('wind', ['thrown', 'solid'])).toBe(false);
    for (const t of WARD_TYPES.filter((x) => x !== 'wind')) expect(wardStops(t, 'air')).toBe(false);
  });
});

describe('ward strength', () => {
  it('the pool absorbs a hit first, and the outcome names the rule that held', () => {
    const c = warded(5000);
    const out = resolveHit(c, ['thrown', 'solid'], 3000);
    expect(out.absorbedByPool).toBe(3000);
    expect(out.through).toBe(0);
    expect(out.held).toEqual(['solid']);
    expect(c.wards[0]!.pool).toBe(2000);
    expect(c.energy).toBe(c.maxEnergy);
  });
  it('then the caster pays', () => {
    const c = warded(1000);
    const out = resolveHit(c, ['thrown', 'solid'], 4000);
    expect(out.paidBySource).toBe(3000);
    expect(c.energy).toBe(c.maxEnergy - 3000);
    expect(out.through).toBe(0);
  });
  it('the caster pays only down to the low line, then the ward breaks mid-hit', () => {
    const c = warded(1000);
    c.energy = lowLine(c) + 500;
    const out = resolveHit(c, ['thrown', 'solid'], 4000);
    expect(out.paidBySource).toBeCloseTo(500);
    expect(c.energy).toBeCloseTo(lowLine(c));
    expect(out.through).toBeCloseTo(2500);
    expect(c.wards[0]!.broken).toBe(true);
  });
  it('a ward never drains its caster into collapse', () => {
    const c = warded(0);
    resolveHit(c, ['thrown', 'solid'], 10_000_000);
    expect(c.energy).toBeCloseTo(lowLine(c));
  });
  it('a gem pays before the ward breaks', () => {
    const c = caster();
    c.gems.push({ id: 'g', energy: 2000 });
    c.wards.push({ id: 'w', type: 'solid', pool: 1000, source: { kind: 'gem', gemId: 'g' }, broken: false });
    const out = resolveHit(c, ['thrown', 'solid'], 5000);
    expect(c.gems[0]!.energy).toBe(0);
    expect(out.through).toBe(2000);
    expect(c.energy).toBe(c.maxEnergy);
  });
  it('a hit through a hole passes the ward untouched, and the outcome says which rule it got past', () => {
    const c = warded(5000, 'thrown');
    const out = resolveHit(c, ['dropped', 'solid'], 3000);
    expect(out.through).toBe(3000);
    expect(out.held).toEqual([]);
    expect(out.passed).toEqual(['thrown']);
    expect(c.wards[0]!.pool).toBe(5000);
  });
  it('an elemental ward ignores a rock', () => {
    const c = warded(5000, 'elemental');
    expect(resolveHit(c, ['thrown', 'solid'], 3000).through).toBe(3000);
  });
  it('broken wards stop nothing', () => {
    const c = warded(5000);
    c.wards[0]!.broken = true;
    const out = resolveHit(c, ['thrown', 'solid'], 100);
    expect(out.through).toBe(100);
    expect(out.passed).toEqual([]);
  });
  it('two wards: the first matching rule takes the hit, the next takes the rest', () => {
    const c = warded(1000, 'thrown');
    c.energy = lowLine(c); // the caster cannot back the first ward
    c.wards.push({ id: 'w2', type: 'solid', pool: 5000, source: { kind: 'caster' }, broken: false });
    const out = resolveHit(c, ['thrown', 'solid'], 3000);
    expect(out.held).toEqual(['thrown', 'solid']);
    expect(c.wards[0]!.broken).toBe(true);
    expect(c.wards[1]!.pool).toBe(3000);
    expect(out.through).toBe(0);
  });
});

describe('prefight', () => {
  it('enforces the ward budget', () => {
    let s = duel();
    const budgetPool = wardBudget(s.casters[0]!) / TUNING.wards.setupWaste;
    const a = step(s, { type: 'setWard', casterId: 'p', wardType: 'solid', pool: budgetPool * 0.6 });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    s = a.state;
    const b = step(s, { type: 'setWard', casterId: 'p', wardType: 'body', pool: budgetPool * 0.6 });
    expect(b.ok).toBe(false);
  });
  it('setting a ward costs energy', () => {
    const r = step(duel(), { type: 'setWard', casterId: 'p', wardType: 'solid', pool: 1000 });
    expect(r.ok && r.state.casters[0]!.energy).toBe(r.ok && r.state.casters[0]!.maxEnergy - 1000 * TUNING.wards.setupWaste);
  });
  it('no wards can be set after combat begins', () => {
    const r = step(duel(), { type: 'beginCombat' });
    if (!r.ok) throw new Error();
    expect(step(r.state, { type: 'setWard', casterId: 'p', wardType: 'solid', pool: 1000 }).ok).toBe(false);
  });
});
