import { describe, expect, it } from 'vitest';
import { makeRegistry, RUNES } from '../../src/data/runes';
import { TUNING } from '../../src/data/tuning';
import { vael, lowLine, quickRecoveryRefund, step } from '../../src/engine';
import { duel, find, ok, turnOf } from './helpers';

const WITH_FOE = makeRegistry([...RUNES, { id: 'foe', type: 'target', word: 'foe', glyph: 'M12 4v16 M6 9h12', matches: ['caster'] }]);

describe('casting', () => {
  it('pays the price and applies the effect', () => {
    let s = turnOf(duel(), 'p');
    const before = find(s, 'p').energy;
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['cool', 'water'], params: { power: 0, targetIds: ['puddle'] } });
    expect(find(s, 'p').energy).toBeLessThan(before);
    expect(s.objects.find((o) => o.id === 'puddle')!.temperature).toBe(4);
  });
  it('freezing water changes its phase and stays frozen', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['cool', 'water'], params: { power: 0.1, targetIds: ['cup'] } });
    expect(s.objects.find((o) => o.id === 'cup')!.temperature).toBeLessThan(0);
    expect(s.log.some((l) => l.text.includes('freezes solid'))).toBe(true);
  });
  it('a grammar error is rejected and nothing changes', () => {
    const s = turnOf(duel(), 'p');
    const r = step(s, { type: 'cast', casterId: 'p', runes: ['stone', 'lift'], params: { power: 1 } });
    expect(r.ok).toBe(false);
  });
  it('a thrown rock meets the object ward', () => {
    let s = ok(duel(), { type: 'setWard', casterId: 'e', wardType: 'object', pool: 20_000 });
    s = turnOf(s, 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push', 'stone'], params: { power: 0.5, targetIds: ['rock'], aimAt: 'e' } });
    const e = find(s, 'e');
    expect(e.wards[0]!.pool).toBeLessThan(20_000);
  });
  it('a rock with no ward drains energy by the hit factor', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push', 'stone'], params: { power: 0.5, targetIds: ['rock'], aimAt: 'e' } });
    const v = 2 + (40 - 2) * 0.5;
    const loss = 0.5 * 10 * v * v * TUNING.hits.energyFactor;
    expect(s.log.some((l) => l.text.includes(`E loses ${vael(loss)}`))).toBe(true);
  });
  it('air gets past an object ward and shoves the target', () => {
    let s = ok(duel(), { type: 'setWard', casterId: 'e', wardType: 'object', pool: 20_000 });
    s = turnOf(s, 'p');
    const x0 = find(s, 'e').position.x;
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push'], params: { power: 1, aimAt: 'e' } });
    expect(find(s, 'e').position.x).toBeGreaterThan(x0);
    expect(find(s, 'e').wards[0]!.pool).toBe(20_000);
  });
  it('air push needs an aim; block needs a ward type', () => {
    const s = turnOf(duel(), 'p');
    expect(step(s, { type: 'cast', casterId: 'p', runes: ['push'], params: { power: 1 } }).ok).toBe(false);
    expect(step(s, { type: 'cast', casterId: 'p', runes: ['block'], params: { power: 1 } }).ok).toBe(false);
  });
  it('block raises a ward during combat', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['block'], params: { power: 0, wardType: 'elemental' } });
    expect(find(s, 'p').wards.map((w) => w.type)).toEqual(['elemental']);
  });
  it('a body ward stops a push cast directly on you (new rune added as data)', () => {
    let s = ok(duel(), { type: 'setWard', casterId: 'e', wardType: 'body', pool: 20_000 }, WITH_FOE);
    s = turnOf(s, 'p');
    const x0 = find(s, 'e').position.x;
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push', 'foe'], params: { power: 0.3, targetIds: ['e'] } }, WITH_FOE);
    expect(find(s, 'e').position.x).toBe(x0);
    expect(find(s, 'e').wards[0]!.pool).toBeLessThan(20_000);
  });
  it('an elemental ward takes heat aimed at the body; an object ward does not', () => {
    let s = ok(duel(), { type: 'setWard', casterId: 'e', wardType: 'object', pool: 5_000 }, WITH_FOE);
    s = ok(s, { type: 'setWard', casterId: 'e', wardType: 'elemental', pool: 10_000 }, WITH_FOE);
    s = turnOf(s, 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['heat', 'foe'], params: { power: 0, targetIds: ['e'] } }, WITH_FOE);
    const [objectWard, elementalWard] = find(s, 'e').wards;
    expect(objectWard!.pool).toBe(5_000);
    expect(elementalWard!.pool).toBeLessThan(10_000);
  });
});

describe('Quick Recovery in play', () => {
  it('refunds part of a big spell', () => {
    let s = turnOf(duel(), 'p');
    const p0 = find(s, 'p');
    const r = step(s, { type: 'cast', casterId: 'p', runes: ['lift', 'stone'], params: { power: 1, targetIds: ['boulder'] } });
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    expect(s.log.some((l) => l.text.startsWith('Quick Recovery'))).toBe(true);
    expect(quickRecoveryRefund(p0, p0.maxEnergy)).toBeGreaterThan(0);
  });
  it('slowly still earns the refund, based on the full cost', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['lift', 'stone', 'slowly'], params: { power: 1, targetIds: ['boulder'] } });
    expect(s.log.some((l) => l.text.startsWith('Quick Recovery'))).toBe(true);
  });
});

describe('overcasting and held spells', () => {
  it('casting past zero still resolves the spell, then the caster collapses', () => {
    let s = structuredClone(turnOf(duel(), 'p'));
    find(s, 'p').energy = 5_000; // test setup: far less than boiling a puddle costs
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['heat', 'water'], params: { power: 1, targetIds: ['puddle'] } });
    expect(s.objects.find((o) => o.id === 'puddle')!.temperature).toBeGreaterThan(100);
    expect(find(s, 'p').knockedOut).toBe('collapse');
    expect(s.phase).toBe('over');
    expect(s.result?.winner).toBe('enemy');
  });
  it('a held spell drains every turn until released', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['lift', 'stone'], params: { power: 0.2, targetIds: ['boulder'] } });
    const hold = find(s, 'p').sustained[0]!;
    expect(s.objects.find((o) => o.id === 'boulder')!.heldBy).toBe('p');
    s = turnOf(s, 'p');
    expect(s.log.some((l) => l.text.includes('holds'))).toBe(true);
    s = ok(s, { type: 'release', casterId: 'p', sustainedId: hold.id });
    expect(find(s, 'p').sustained).toHaveLength(0);
    expect(s.objects.find((o) => o.id === 'boulder')!.height).toBe(0);
    const logLen = s.log.filter((l) => l.text.includes('holds')).length;
    s = turnOf(s, 'p');
    expect(s.log.filter((l) => l.text.includes('holds')).length).toBe(logLen);
  });
  it('collapsing while holding drops the boulder', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['lift', 'stone'], params: { power: 0.2, targetIds: ['boulder'] } });
    const p = find(s, 'p');
    p.energy = 1; // test setup: on the edge of collapse
    p.sustained[0]!.upkeep = 1_000_000;
    s = turnOf(s, 'p');
    expect(s.phase).toBe('over');
    expect(find(s, 'p').knockedOut).toBe('collapse');
    expect(find(s, 'p').sustained).toHaveLength(0);
    expect(s.objects.find((o) => o.id === 'boulder')!.heldBy).toBeNull();
  });
  it('slowly pays in instalments over later turns', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push', 'stone', 'slowly'], params: { power: 0.5, targetIds: ['rock'] } });
    expect(find(s, 'p').installments[0]!.turnsLeft).toBe(TUNING.spells.slowlyTurns - 1);
    s = turnOf(s, 'p');
    expect(find(s, 'p').installments[0]?.turnsLeft ?? 0).toBe(TUNING.spells.slowlyTurns - 2);
  });
  it('Rebound triggers when climbing back from Drained', () => {
    let s = turnOf(duel(), 'p');
    const p = find(s, 'p');
    p.energy = lowLine(p) - 1;
    p.rebound.wasDrained = true;
    p.energy = p.maxEnergy * 0.49;
    s = ok(s, { type: 'pass', casterId: 'p' });
    s = turnOf(s, 'p'); // regen lifts p above the recovery line
    expect(find(s, 'p').rebound.activeTurns).toBeGreaterThan(0);
    expect(s.log.some((l) => l.text.includes('rebounds'))).toBe(true);
  });
});

describe('thrown things come to rest', () => {
  it('a rock that hits a mage lands at their feet, on the side it came from, not inside them', () => {
    let s = turnOf(duel(), 'p');
    s = ok(s, { type: 'cast', casterId: 'p', runes: ['push', 'stone'], params: { power: 0.5, targetIds: ['rock'], aimAt: 'e' } });
    const rock = s.objects.find((o) => o.id === 'rock')!;
    const e = find(s, 'e');
    const gap = Math.hypot(rock.position.x - e.position.x, rock.position.y - e.position.y);
    expect(gap).toBeCloseTo(TUNING.movement.bodyRadius + (rock.radius ?? 0));
    expect(rock.position.x).toBeLessThan(e.position.x);
  });
});
