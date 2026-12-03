import { describe, expect, it } from 'vitest';
import { RUNES, RUNE_REGISTRY } from '../../src/data/runes';
import { TUNING } from '../../src/data/tuning';
import type { Candidates } from '../../src/engine/targeting';
import { SpellBuilder } from '../../src/ui/spellBuilder';
import { chooseSpot, clickCandidate, NO_TARGETING, syncTargeting, toParams } from '../../src/ui/targeting';
import { pickAt } from '../../src/ui/picking';
import { clampPower, formatPower, hasPower, stepPower } from '../../src/ui/power';
import type { VerbRune } from '../../src/data/runes';

const b = new SpellBuilder(RUNE_REGISTRY);
const CANDS: Candidates = {
  targets: [
    { id: 'rock', kind: 'object', runeId: 'stone' },
    { id: 'boulder', kind: 'object', runeId: 'stone' },
    { id: 'puddle', kind: 'object', runeId: 'water' },
  ],
  aims: ['wild', 'add'],
  needsAim: true, wantsSpot: false,
};

describe('targeting clicks', () => {
  it('clicking a target after a verb adds the matching target rune', () => {
    const r = clickCandidate(b.add('push'), NO_TARGETING, CANDS, 'rock', false);
    expect(r.builder.runes).toEqual(['push', 'stone']);
    expect(r.targeting.targetIds).toEqual(['rock']);
  });
  it('a target that does not match the chosen rune is ignored', () => {
    const r = clickCandidate(b.add('push').add('stone'), NO_TARGETING, CANDS, 'puddle', false);
    expect(r.targeting.targetIds).toEqual([]);
    expect(r.builder.runes).toEqual(['push', 'stone']);
  });
  it('shift adds more; clicking a chosen one again removes it', () => {
    let r = clickCandidate(b.add('lift'), NO_TARGETING, CANDS, 'rock', false);
    r = clickCandidate(r.builder, r.targeting, CANDS, 'boulder', true);
    expect(r.targeting.targetIds).toEqual(['rock', 'boulder']);
    r = clickCandidate(r.builder, r.targeting, CANDS, 'rock', true);
    expect(r.targeting.targetIds).toEqual(['boulder']);
    r = clickCandidate(r.builder, r.targeting, CANDS, 'boulder', false);
    expect(r.targeting.targetIds).toEqual([]);
  });
  it('a plain click replaces the selection', () => {
    let r = clickCandidate(b.add('lift'), NO_TARGETING, CANDS, 'rock', false);
    r = clickCandidate(r.builder, r.targeting, CANDS, 'boulder', false);
    expect(r.targeting.targetIds).toEqual(['boulder']);
  });
  it('clicking a mage sets the aim; clicking it again clears it', () => {
    let r = clickCandidate(b.add('push'), NO_TARGETING, CANDS, 'wild', false);
    expect(r.targeting.aimAt).toBe('wild');
    expect(r.builder.runes).toEqual(['push']);
    r = clickCandidate(r.builder, r.targeting, CANDS, 'wild', false);
    expect(r.targeting.aimAt).toBeNull();
  });
  it('changing the target rune clears the old targets; clearing the spell clears everything', () => {
    const t = { targetIds: ['rock'], aimAt: 'wild' };
    const before = b.add('push').add('stone');
    expect(syncTargeting(before, b.add('push'), t, CANDS)).toEqual({ targetIds: [], aimAt: 'wild', at: null });
    expect(syncTargeting(before, before, t, CANDS)).toEqual({ ...t, at: null });
    expect(syncTargeting(before, b, t, CANDS)).toEqual(NO_TARGETING);
    expect(syncTargeting(before, before, t, { ...CANDS, aims: [] }).aimAt).toBeNull();
  });
  it('a ground click aims at a spot only when the spell wants one, and replaces a mage aim', () => {
    const t = { targetIds: [], aimAt: 'wild', at: null };
    expect(chooseSpot(t, CANDS, { x: 1, y: 2 })).toBe(t);
    const spot = chooseSpot(t, { ...CANDS, wantsSpot: true }, { x: 1, y: 2 });
    expect(spot).toEqual({ targetIds: [], aimAt: null, at: { x: 1, y: 2 } });
    expect(toParams(spot, 0.5, null)).toEqual({ power: 0.5, at: { x: 1, y: 2 } });
    expect(syncTargeting(b.add('push'), b.add('push'), spot, CANDS).at).toBeNull();
  });
  it('builds engine params', () => {
    expect(toParams(NO_TARGETING, 0.4, null)).toEqual({ power: 0.4 });
    expect(toParams({ targetIds: ['rock'], aimAt: 'wild' }, 1, 'body')).toEqual({ power: 1, targetIds: ['rock'], aimAt: 'wild', wardType: 'body' });
  });
});

describe('pickAt', () => {
  const pts = [
    { id: 'a', role: 'target' as const, x: 100, y: 100 },
    { id: 'b', role: 'target' as const, x: 110, y: 100 },
    { id: 'c', role: 'aim' as const, x: 300, y: 300 },
  ];
  it('finds one candidate', () => {
    expect(pickAt(pts, { x: 300, y: 305 }, 20).map((p) => p.id)).toEqual(['c']);
  });
  it('returns overlapping candidates nearest first', () => {
    expect(pickAt(pts, { x: 108, y: 100 }, 20).map((p) => p.id)).toEqual(['b', 'a']);
  });
  it('nothing outside the radius', () => {
    expect(pickAt(pts, { x: 200, y: 200 }, 20)).toEqual([]);
  });
});

describe('power', () => {
  const verb = (id: string) => RUNES.find((r) => r.id === id) as VerbRune;
  it('formats each unit', () => {
    expect(formatPower(verb('lift'), 0)).toBe('0.5 m');
    expect(formatPower(verb('push'), 1)).toBe('40 m/s');
    expect(formatPower(verb('heat'), 0)).toBe('+1 °C');
    expect(formatPower(verb('cool'), 1)).toBe('−60 °C');
    expect(formatPower(verb('block'), 0)).toBe('0.01 vael ward');
    expect(formatPower(verb('stop'), 0.5)).toBe('');
  });
  it('knows which spells have a power setting', () => {
    expect(hasPower([verb('stop')])).toBe(false);
    expect(hasPower([verb('stop'), verb('push')])).toBe(true);
  });
  it('clamps and steps', () => {
    expect(clampPower(-1)).toBe(0);
    expect(clampPower(2)).toBe(1);
    expect(stepPower(0.5, 1)).toBeCloseTo(0.5 + TUNING.ui.powerStep);
    expect(stepPower(1, 1)).toBe(1);
    expect(stepPower(0, -1)).toBe(0);
  });
});
