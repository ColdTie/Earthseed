import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { lowLine, resolveHit, step, wardBudget, wardStops, type Caster } from '../../src/engine';
import { caster, duel } from './helpers';

function warded(pool: number, type: 'object' | 'elemental' | 'body' = 'object'): Caster {
  const c = caster();
  c.wards.push({ id: 'w1', type, pool, source: { kind: 'caster' }, broken: false });
  return c;
}

describe('wards', () => {
  it('each ward stops only its own kind of threat; nothing stops air', () => {
    expect(wardStops('object', 'object')).toBe(true);
    expect(wardStops('object', 'elemental')).toBe(false);
    expect(wardStops('elemental', 'elemental')).toBe(true);
    expect(wardStops('body', 'body')).toBe(true);
    for (const t of ['object', 'elemental', 'body'] as const) expect(wardStops(t, 'air')).toBe(false);
  });
  it('the pool absorbs a hit first', () => {
    const c = warded(5000);
    const out = resolveHit(c, 'object', 3000);
    expect(out.absorbedByPool).toBe(3000);
    expect(out.through).toBe(0);
    expect(c.wards[0]!.pool).toBe(2000);
    expect(c.energy).toBe(c.maxEnergy);
  });
  it('then the caster pays', () => {
    const c = warded(1000);
    const out = resolveHit(c, 'object', 4000);
    expect(out.paidBySource).toBe(3000);
    expect(c.energy).toBe(c.maxEnergy - 3000);
    expect(out.through).toBe(0);
  });
  it('the caster pays only down to the low line, then the ward breaks mid-hit', () => {
    const c = warded(1000);
    c.energy = lowLine(c) + 500;
    const out = resolveHit(c, 'object', 4000);
    expect(out.paidBySource).toBeCloseTo(500);
    expect(c.energy).toBeCloseTo(lowLine(c));
    expect(out.through).toBeCloseTo(2500);
    expect(c.wards[0]!.broken).toBe(true);
  });
  it('a ward never drains its caster into collapse', () => {
    const c = warded(0);
    resolveHit(c, 'object', 10_000_000);
    expect(c.energy).toBeCloseTo(lowLine(c));
  });
  it('a gem pays before the ward breaks', () => {
    const c = caster();
    c.gems.push({ id: 'g', energy: 2000 });
    c.wards.push({ id: 'w', type: 'object', pool: 1000, source: { kind: 'gem', gemId: 'g' }, broken: false });
    const out = resolveHit(c, 'object', 5000);
    expect(c.gems[0]!.energy).toBe(0);
    expect(out.through).toBe(2000);
    expect(c.energy).toBe(c.maxEnergy);
  });
  it('an elemental ward ignores a rock', () => {
    const c = warded(5000, 'elemental');
    expect(resolveHit(c, 'object', 3000).through).toBe(3000);
  });
  it('broken wards stop nothing', () => {
    const c = warded(5000);
    c.wards[0]!.broken = true;
    expect(resolveHit(c, 'object', 100).through).toBe(100);
  });
});

describe('prefight', () => {
  it('enforces the ward budget', () => {
    let s = duel();
    const budgetPool = wardBudget(s.casters[0]!) / TUNING.wards.setupWaste;
    const a = step(s, { type: 'setWard', casterId: 'p', wardType: 'object', pool: budgetPool * 0.6 });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    s = a.state;
    const b = step(s, { type: 'setWard', casterId: 'p', wardType: 'body', pool: budgetPool * 0.6 });
    expect(b.ok).toBe(false);
  });
  it('setting a ward costs energy', () => {
    const r = step(duel(), { type: 'setWard', casterId: 'p', wardType: 'object', pool: 1000 });
    expect(r.ok && r.state.casters[0]!.energy).toBe(r.ok && r.state.casters[0]!.maxEnergy - 1000 * TUNING.wards.setupWaste);
  });
  it('no wards can be set after combat begins', () => {
    const r = step(duel(), { type: 'beginCombat' });
    if (!r.ok) throw new Error();
    expect(step(r.state, { type: 'setWard', casterId: 'p', wardType: 'object', pool: 1000 }).ok).toBe(false);
  });
});
