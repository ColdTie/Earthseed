import { describe, expect, it } from 'vitest';
import { RUNES, RUNE_REGISTRY } from '../../src/data/runes';
import { TUNING } from '../../src/data/tuning';
import { SpellBuilder } from '../../src/ui/spellBuilder';
import { layoutRing, RING_SIZE, sigilPath, sigilPoints } from '../../src/ui/ringLayout';
import { SigilStore, type KeyValueStore } from '../../src/ui/sigilStore';
import { barSegments, glowIntensity } from '../../src/ui/energyMath';
import { describeTouches, plural } from '../../src/ui/describe';
import type { RuneDef } from '../../src/data/runes';

describe('SpellBuilder', () => {
  const b = new SpellBuilder(RUNE_REGISTRY);
  it('adds allowed runes and ignores the rest', () => {
    const lift = b.add('lift');
    expect(lift.runes).toEqual(['lift']);
    expect(b.add('stone').runes).toEqual([]);
    expect(lift.add('stone').add('push').runes).toEqual(['lift', 'stone']);
  });
  it('undo and clear', () => {
    const s = b.add('lift').add('stone');
    expect(s.undo().runes).toEqual(['lift']);
    expect(s.clear().isEmpty).toBe(true);
    expect(b.undo().isEmpty).toBe(true);
  });
  it('is valid only when the spell parses', () => {
    expect(b.add('lift').isValid).toBe(false);
    expect(b.add('lift').add('stone').isValid).toBe(true);
    expect(b.add('push').isValid).toBe(true);
  });
  it('labels the spell and knows when a ward type is needed', () => {
    expect(b.add('cool').add('water').add('slowly').label).toBe('cool water slowly');
    expect(b.add('block').needsWardType).toBe(true);
    expect(b.add('lift').needsWardType).toBe(false);
  });
  it('loads a saved spell only if it is legal', () => {
    expect(b.load(['heat', 'stone']).runes).toEqual(['heat', 'stone']);
    expect(b.add('push').load(['stone', 'heat']).runes).toEqual(['push']);
  });
});

describe('ring layout', () => {
  const slots = layoutRing(RUNES);
  it('places every rune on the ring', () => {
    expect(slots.map((s) => s.id).sort()).toEqual(RUNES.map((r) => r.id).sort());
    for (const s of slots) {
      expect(Math.hypot(s.x - RING_SIZE / 2, s.y - RING_SIZE / 2)).toBeCloseTo(TUNING.ui.ringRadius);
    }
  });
  it('keeps each type together, in order: verbs, targets, modifiers', () => {
    const types = slots.map((s) => s.type);
    expect(types).toEqual([...types].sort((a, b) => ['verb', 'target', 'modifier'].indexOf(a) - ['verb', 'target', 'modifier'].indexOf(b)));
    for (let k = 1; k < slots.length; k++) expect(slots[k]!.angle).toBeGreaterThan(slots[k - 1]!.angle);
  });
  it('no two runes overlap', () => {
    for (const a of slots) for (const b of slots) {
      if (a === b) continue;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(TUNING.ui.runeRadius * 2);
    }
  });
  it('the same spell always draws the same sigil; a different order draws a different one', () => {
    const a = sigilPath(sigilPoints(['heat', 'push', 'stone'], slots));
    expect(sigilPath(sigilPoints(['heat', 'push', 'stone'], slots))).toBe(a);
    expect(sigilPath(sigilPoints(['push', 'heat', 'stone'], slots))).not.toBe(a);
    expect(sigilPoints([], slots)).toHaveLength(1);
  });
  it('grows as runes unlock: wider first, then smaller discs, never overlapping', () => {
    const more: RuneDef[] = [];
    for (let k = 0; k < 6; k++) more.push({ ...RUNES[0]!, id: `v${k}`, word: `v${k}` });
    for (let k = 0; k < 4; k++) more.push({ ...RUNES.find((r) => r.type === 'target')!, id: `t${k}`, word: `t${k}` });
    const big = layoutRing([...RUNES, ...more]);
    expect(big).toHaveLength(RUNES.length + 10);
    const radius = Math.hypot(big[0]!.x - RING_SIZE / 2, big[0]!.y - RING_SIZE / 2);
    expect(radius).toBeGreaterThan(TUNING.ui.ringRadius);
    expect(radius).toBeLessThanOrEqual(TUNING.ui.ringMaxRadius + 1e-9);
    const scale = big[0]!.scale;
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThanOrEqual(TUNING.ui.runeMinScale);
    for (const a of big) for (const b of big) {
      if (a === b) continue;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(TUNING.ui.runeRadius * 2 * scale);
    }
    expect(slots.every((s) => s.scale === 1)).toBe(true);
  });
  it('scales sigils for the quick bar', () => {
    const path = sigilPath([{ x: RING_SIZE, y: RING_SIZE }], 64);
    expect(path).toBe('M64.0 64.0');
  });
});

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('SigilStore', () => {
  it('saves and loads back', () => {
    const m = memory();
    new SigilStore(m).save('fling', ['push', 'stone']);
    expect(new SigilStore(m).list()).toEqual([{ name: 'fling', runes: ['push', 'stone'] }]);
  });
  it('a repeated name replaces the old sigil', () => {
    const s = new SigilStore(memory());
    s.save('x', ['push']);
    s.save('x', ['lift', 'stone']);
    expect(s.list()).toEqual([{ name: 'x', runes: ['lift', 'stone'] }]);
  });
  it('deletes', () => {
    const s = new SigilStore(memory());
    s.save('a', ['push']);
    s.remove('a');
    expect(s.list()).toEqual([]);
  });
  it('stops when the bar is full', () => {
    const s = new SigilStore(memory());
    for (let k = 0; k < TUNING.ui.maxSigils; k++) expect(s.save(`s${k}`, ['push'])).toBe(true);
    expect(s.save('one more', ['push'])).toBe(false);
  });
  it('one signature spell, shown first; the star toggles', () => {
    const m = memory();
    const s = new SigilStore(m);
    s.save('fling', ['push', 'stone']);
    s.save('Hearthstrike', ['heat', 'push', 'stone']);
    expect(s.signature).toBeNull();
    s.setSignature('Hearthstrike');
    expect(s.signature?.name).toBe('Hearthstrike');
    expect(s.list().map((x) => x.name)).toEqual(['Hearthstrike', 'fling']);
    expect(new SigilStore(m).signature?.name).toBe('Hearthstrike');
    s.setSignature('fling');
    expect(s.list().filter((x) => x.signature).map((x) => x.name)).toEqual(['fling']);
    s.setSignature('fling');
    expect(s.signature).toBeNull();
    s.setSignature('nobody');
    expect(s.signature).toBeNull();
    expect(s.find(['heat', 'push', 'stone'])?.name).toBe('Hearthstrike');
    expect(s.find(['heat'])).toBeNull();
  });
  it('remembers recent casts up front, newest first, without repeats or saved spells', () => {
    const m = memory();
    const s = new SigilStore(m);
    s.noteCast(['push', 'stone']);
    s.noteCast(['heat', 'water']);
    s.noteCast(['push', 'stone']);
    expect(s.recent()).toEqual([['push', 'stone'], ['heat', 'water']]);
    s.save('fling', ['push', 'stone']);
    expect(s.recent()).toEqual([['heat', 'water']]);
    for (let k = 0; k < TUNING.ui.maxRecent + 2; k++) s.noteCast(['cool', 'air', `m${k}`]);
    expect(s.recent()).toHaveLength(TUNING.ui.maxRecent);
    expect(new SigilStore(m).recent()).toEqual(s.recent());
    s.noteCast([]);
    expect(s.recent()).toHaveLength(TUNING.ui.maxRecent);
  });
  it('broken stored data comes back empty', () => {
    const m = memory();
    m.data.set('magic-engine.sigils.v1', '{not json');
    expect(new SigilStore(m).list()).toEqual([]);
    m.data.set('magic-engine.sigils.v1', JSON.stringify([{ name: 1 }, { name: 'ok', runes: ['push'] }]));
    expect(new SigilStore(m).list()).toEqual([{ name: 'ok', runes: ['push'] }]);
  });
  it('a storage that throws, or none at all, never breaks the game', () => {
    const bad: KeyValueStore = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    const s = new SigilStore(bad);
    expect(s.list()).toEqual([]);
    expect(s.save('a', ['push'])).toBe(true);
    expect(s.list()).toHaveLength(1);
    expect(new SigilStore(null).save('b', ['push'])).toBe(true);
  });
});

describe('energy bar maths', () => {
  it('segments always fit in the bar', () => {
    for (const [e, pay, refund] of [[50, 10, 2], [50, 80, 5], [0, 10, 0], [100, 0, 0], [100, 100, 50]] as const) {
      const s = barSegments(e, 100, pay, refund);
      for (const v of [s.kept, s.cost, s.refund]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(s.kept + s.cost).toBeLessThanOrEqual(1 + 1e-9);
      expect(s.refund).toBeLessThanOrEqual(s.cost + 1e-9);
    }
  });
  it('an overcast empties the bar and shows no refund', () => {
    const s = barSegments(30, 100, 50, 10);
    expect(s.kept).toBe(0);
    expect(s.cost).toBeCloseTo(0.3);
    expect(s.refund).toBe(0);
    expect(s.overcast).toBe(true);
  });
  it('shows the refund and the two lines', () => {
    const s = barSegments(80, 100, 30, 6);
    expect(s.kept).toBeCloseTo(0.5);
    expect(s.cost).toBeCloseTo(0.3);
    expect(s.refund).toBeCloseTo(0.06);
    expect(s.lowLine).toBe(TUNING.energy.lowLine);
    expect(s.recoveryLine).toBe(TUNING.energy.recoveryLine);
  });
});

describe('glow maths', () => {
  it('is brightest at full energy and dark at zero', () => {
    expect(glowIntensity(100, 100, 0)).toBeCloseTo(TUNING.ui.glowMax);
    expect(glowIntensity(0, 100, 0)).toBe(0);
    expect(glowIntensity(60, 100, 0)).toBeLessThan(glowIntensity(90, 100, 0));
  });
  it('flickers only while Drained', () => {
    const healthy = [0, 0.1, 0.2, 0.3].map((t) => glowIntensity(60, 100, t));
    expect(new Set(healthy.map((v) => v.toFixed(6))).size).toBe(1);
    const drained = [0, 0.05, 0.1, 0.15].map((t) => glowIntensity(10, 100, t));
    expect(new Set(drained.map((v) => v.toFixed(6))).size).toBeGreaterThan(1);
  });
  it('dims by the previewed cost', () => {
    expect(glowIntensity(80, 100, 0, 30)).toBeCloseTo(glowIntensity(50, 100, 0));
    expect(glowIntensity(20, 100, 0, 30)).toBe(0);
  });
});

describe('mind defense dims the glow', () => {
  it('low Guard glows fully; high Guard dims, never below the floor', async () => {
    const { guardDim } = await import('../../src/ui/energyMath');
    expect(guardDim(10)).toBe(1);
    expect(guardDim(TUNING.scry.glowGuardFree)).toBe(1);
    expect(guardDim(TUNING.scry.glowGuardFree + TUNING.scry.glowGuardSpan / 2)).toBeCloseTo(1 - TUNING.scry.glowMaxDim / 2);
    expect(guardDim(1000)).toBeCloseTo(1 - TUNING.scry.glowMaxDim);
  });
});

describe('describing what a vague spell touches', () => {
  it('counts by name, keeps order, and knows its plurals', () => {
    const names: Record<string, string> = { a: 'puddle', b: 'puddle', c: 'rain barrel', d: 'river strip', e: 'river strip', f: 'river strip', g: 'dry grass', h: 'dry grass' };
    expect(describeTouches(['a', 'b', 'c', 'd', 'e', 'f'], (id) => names[id]!)).toBe('2 puddles, the rain barrel and 3 river strips');
    expect(describeTouches(['c'], (id) => names[id]!)).toBe('the rain barrel');
    expect(describeTouches(['g', 'h'], (id) => names[id]!)).toBe('2 patches of dry grass');
    expect(describeTouches([], () => 'x')).toBe('');
    expect(plural('boulder', 1)).toBe('the boulder');
  });
});
