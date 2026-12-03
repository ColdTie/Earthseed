import { describe, expect, it } from 'vitest';
import { RUNE_REGISTRY } from '../../src/data/runes';
import { TUNING } from '../../src/data/tuning';
import { lowLine, nextAllowed, parseSpell, passiveStatus, previewCast } from '../../src/engine';
import { caster, duel, find, ok, troughDuel, turnOf } from './helpers';

const next = (ids: string[]) => nextAllowed(ids, RUNE_REGISTRY).sort();
const VERBS = ['block', 'cool', 'heat', 'lift', 'push', 'stop'];

describe('nextAllowed', () => {
  it('starts with verbs only', () => {
    expect(next([])).toEqual(VERBS);
  });
  it('after a verb: more verbs, a target, or a modifier', () => {
    expect(next(['lift'])).toEqual(['cool', 'heat', 'lift', 'metal', 'push', 'stone', 'stop', 'water', 'wood', 'grass', 'air', 'fire'].sort());
    expect(next(['push'])).toEqual(['cool', 'heat', 'lift', 'metal', 'push', 'slowly', 'wide', 'narrow', 'stone', 'stop', 'water', 'wood', 'grass', 'air', 'fire', 'block'].sort());
  });
  it('after a target: only modifiers', () => {
    expect(next(['lift', 'stone'])).toEqual(['narrow', 'slowly', 'wide']);
  });
  it('block never takes a target, and cannot mix with verbs that need one', () => {
    expect(next(['block'])).toEqual(['block', 'narrow', 'push', 'slowly', 'wide']);
    expect(next(['lift'])).not.toContain('block');
  });
  it('a broken prefix allows nothing', () => {
    expect(next(['stone'])).toEqual([]);
    expect(next(['lift', 'stone', 'lift'])).toEqual([]);
    expect(next(['dragon'])).toEqual([]);
  });
  it('every suggestion keeps the spell completable', () => {
    // Walk every path up to 4 runes: each reachable prefix can still be finished.
    const complete = (ids: string[], depth: number): boolean => {
      if (parseSpell(ids, RUNE_REGISTRY).ok) return true;
      if (depth === 0) return true;
      return next(ids).some((r) => complete([...ids, r], depth - 1));
    };
    const walk = (ids: string[], depth: number): void => {
      if (depth === 0) return;
      for (const r of next(ids)) {
        expect(complete([...ids, r], 2)).toBe(true);
        walk([...ids, r], depth - 1);
      }
    };
    walk([], 3);
  });
});

describe('previewCast', () => {
  it('never changes its input', () => {
    const s = turnOf(duel(), 'p');
    const before = JSON.stringify(s);
    previewCast(s, 'p', ['lift', 'stone'], { power: 0.5, targetIds: ['boulder'] });
    expect(JSON.stringify(s)).toBe(before);
  });
  it('matches a real cast exactly', () => {
    const s = turnOf(troughDuel(), 'p');
    const pv = previewCast(s, 'p', ['cool', 'water'], { power: 1, targetIds: ['trough'] });
    const after = ok(s, { type: 'cast', casterId: 'p', runes: ['cool', 'water'], params: { power: 1, targetIds: ['trough'] } });
    expect(pv.ok).toBe(true);
    if (!pv.ok) return;
    expect(pv.energyAfter).toBeCloseTo(find(after, 'p').energy);
    expect(pv.refund).toBeGreaterThan(0);
    expect(pv.payNow).toBeCloseTo(pv.price.total);
  });
  it('reports the first instalment for slowly', () => {
    const s = turnOf(duel(), 'p');
    const pv = previewCast(s, 'p', ['lift', 'stone', 'slowly'], { power: 1, targetIds: ['boulder'] });
    expect(pv.ok && pv.payNow).toBeCloseTo(pv.ok ? pv.price.total / TUNING.spells.slowlyTurns : 0);
  });
  it('flags collapse and entering the Drained zone', () => {
    const s = structuredClone(turnOf(duel(), 'p'));
    find(s, 'p').energy = 3_000;
    const pv = previewCast(s, 'p', ['lift', 'stone'], { power: 1, targetIds: ['boulder'] });
    expect(pv.ok && pv.collapses).toBe(true);
    find(s, 'p').energy = lowLine(find(s, 'p')) + 2_000;
    const pv2 = previewCast(s, 'p', ['push', 'stone'], { power: 0.6, targetIds: ['rock'] });
    expect(pv2.ok && pv2.drains).toBe(true);
    expect(pv2.ok && pv2.collapses).toBe(false);
  });
  it('flags a Rebound when a refund lifts a Drained caster over the recovery line', () => {
    const s = structuredClone(turnOf(duel(), 'p'));
    const p = find(s, 'p');
    p.rebound.wasDrained = true;
    p.energy = p.maxEnergy * 0.55; // already above the recovery line
    const pv = previewCast(s, 'p', ['stop', 'stone'], { power: 0, targetIds: ['rock'] });
    expect(pv.ok && pv.rebounds).toBe(true);
  });
  it('returns errors for bad spells and missing settings', () => {
    const s = turnOf(duel(), 'p');
    expect(previewCast(s, 'p', ['stone'], { power: 1 }).ok).toBe(false);
    expect(previewCast(s, 'p', ['block'], { power: 1 }).ok).toBe(false);
    expect(previewCast(s, 'nobody', ['push'], { power: 1, aimAt: 'e' }).ok).toBe(false);
  });
});

describe('passiveStatus', () => {
  it('Quick Recovery qualifies at the threshold', () => {
    const c = caster();
    const t = c.maxEnergy * TUNING.passives.quickRecovery.thresholdShare;
    expect(passiveStatus(c, t - 1).quickRecovery.qualifies).toBe(false);
    expect(passiveStatus(c, t).quickRecovery.qualifies).toBe(true);
    expect(passiveStatus(c).quickRecovery.qualifies).toBe(false);
  });
  it('Rebound moves through idle, primed, active and cooldown', () => {
    const c = caster();
    expect(passiveStatus(c).rebound.phase).toBe('idle');
    c.rebound.wasDrained = true;
    expect(passiveStatus(c).rebound.phase).toBe('primed');
    c.rebound.activeTurns = 2;
    c.rebound.cooldownTurns = 2;
    expect(passiveStatus(c).rebound).toMatchObject({ phase: 'active', turns: 2 });
    c.rebound.activeTurns = 0;
    c.rebound.cooldownTurns = 1;
    expect(passiveStatus(c).rebound).toMatchObject({ phase: 'cooldown', turns: 1 });
  });
  it('being Drained primes Rebound and opens the mind', () => {
    const c = caster();
    c.energy = 1;
    const s = passiveStatus(c);
    expect(s.rebound.phase).toBe('primed');
    expect(s.composure.open).toBe(true);
    expect(s.composure.guard).toBeLessThan(s.composure.baseGuard);
  });
});
