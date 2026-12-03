/**
 * Ward specialists (spec 8.2): longer rules that also cover the ground and nearby things.
 * The hearth ward keeps off fire underfoot (the hole in every ordinary heat ward); the keeping
 * ward stops spells on things near its caster, but not spells on the caster or things thrown from afar.
 */
import { describe, expect, it } from 'vitest';
import { WARDS } from '../../src/data/wards';
import { TUNING } from '../../src/data/tuning';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { THE_BINDER } from '../../src/data/scenarios';
import { GameSession } from '../../src/game/session';
import { createEncounter, currentActor, lowLine, previewCast, step, wardStops, type Action, type Encounter } from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));
const toPlayer = (s: Encounter) => {
  while (s.phase === 'combat' && currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return structuredClone(s);
};

/** The Binder's adventure on the player's turn, the player standing 6 m west of him. */
function facingTheBinder(): Encounter {
  const s = toPlayer(new GameSession({ scenario: THE_BINDER }).state);
  const b = mage(s, 'binder');
  mage(s, 'player').position = { x: b.position.x - 6, y: b.position.y };
  return s;
}

describe('the rules', () => {
  it('fire underfoot is a hole in heat and elemental wards, and the hearth ward closes it', () => {
    expect(wardStops('heat', ['heat', 'ground'])).toBe(false);
    expect(wardStops('elemental', ['heat', 'ground'])).toBe(false);
    expect(wardStops('heat', 'heat')).toBe(true); // worn metal, a heated body: still stopped
    expect(wardStops('hearth', ['heat', 'ground'])).toBe(true);
    expect(wardStops('hearth', 'cold')).toBe(false);
    expect(wardStops('hearth', ['thrown', 'solid'])).toBe(false);
    expect(wardStops('keep', 'near')).toBe(true);
    expect(wardStops('keep', ['thrown', 'solid'])).toBe(false);
    expect(WARDS.keep.reach).toBeGreaterThan(0);
  });

  it('the Binder sets both specialist rules before round 1', () => {
    const s = new GameSession({ scenario: THE_BINDER }).state;
    expect(mage(s, 'binder').wards.map((w) => w.type).sort()).toEqual(['hearth', 'keep']);
    expect(s.objects.find((o) => o.wornBy === 'binder')?.id).toBe('binder-chain');
    expect(s.casters.some((c) => c.id === 'wild')).toBe(false);
  });
});

describe('the hearth ward', () => {
  it('a mage beside a fire is scorched through a heat ward, but not through a hearth ward', () => {
    const run = (wardType: 'heat' | 'hearth') => {
      let s = createEncounter({ ...SAMPLE_ENCOUNTER, rounds: 10 });
      s = ok(s, { type: 'setWard', casterId: 'wild', wardType, pool: 500_000 });
      s = ok(s, { type: 'beginCombat' });
      s = toPlayer(s);
      const w = mage(s, 'wild');
      const log2 = obj(s, 'log-2');
      w.position = { x: log2.position.x + 0.6, y: log2.position.y };
      log2.burning = 3;
      const before = w.energy;
      const pool = w.wards[0]!.pool;
      // Pass until the Wildcaster's turn has begun (the scorch lands at the start of it).
      s = ok(s, { type: 'pass', casterId: 'player' });
      while (currentActor(s)!.id !== 'wild') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
      return { s, lost: before - mage(s, 'wild').energy, poolLost: pool - mage(s, 'wild').wards[0]!.pool };
    };
    const heat = run('heat');
    expect(heat.poolLost).toBe(0);
    expect(said(heat.s, 'is scorched by the burning')).toBe(true);
    const hearth = run('hearth');
    expect(hearth.poolLost).toBeCloseTo(TUNING.world.fireDamage, 0);
    expect(said(hearth.s, '"No heat touches me, nor the ground beneath me" holds')).toBe(true);
    expect(hearth.lost).toBeLessThan(heat.lost);
  });
});

describe('the keeping ward', () => {
  it('a spell on something near the Binder does not take hold; the caster pays anyway', () => {
    const s0 = facingTheBinder();
    const cast: Action = { type: 'cast', casterId: 'player', runes: ['push', 'wood'], params: { power: 0.5, targetIds: ['tree-2'], aimAt: 'binder' } };
    const pv = previewCast(s0, 'player', cast.runes, cast.params);
    expect(pv.ok && pv.kept).toEqual(['tree-2']);
    const s = ok(s0, cast);
    expect(obj(s, 'tree-2').kind).toBe('tree'); // still standing: it did not topple
    expect(s.events.some((e) => e.type === 'kept' && e.id === 'tree-2' && e.by === 'binder')).toBe(true);
    expect(said(s, '"No spell takes hold of what stands near me" holds')).toBe(true);
    expect(mage(s, 'binder').wards.find((w) => w.type === 'keep')!.pool).toBeLessThan(mage(s0, 'binder').wards.find((w) => w.type === 'keep')!.pool);
    expect(mage(s, 'player').energy).toBeLessThan(mage(s0, 'player').energy);
  });

  it('a stone from beyond his reach still flies, and hits him: the keeping ward does not cover his body', () => {
    const s0 = facingTheBinder();
    const p = mage(s0, 'player');
    const rock = obj(s0, 'rock-1');
    p.position = { x: rock.position.x + 1, y: rock.position.y };
    const before = mage(s0, 'binder').energy;
    const s = ok(s0, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 1, targetIds: ['rock-1'], aimAt: 'binder' } });
    expect(s.events.some((e) => e.type === 'kept')).toBe(false);
    expect(s.events.some((e) => e.type === 'hit' && e.id === 'binder' && e.energy > 0)).toBe(true);
  });

  it('a spent keeping ward breaks and the thing answers', () => {
    const s0 = facingTheBinder();
    const b = mage(s0, 'binder');
    b.wards.find((w) => w.type === 'keep')!.pool = 1;
    b.energy = lowLine(b); // nothing to spare: the ward cannot pay from him
    const s = ok(s0, { type: 'cast', casterId: 'player', runes: ['push', 'wood'], params: { power: 0.5, targetIds: ['tree-2'], aimAt: 'binder' } });
    expect(mage(s, 'binder').wards.find((w) => w.type === 'keep')!.broken).toBe(true);
    expect(s.events.some((e) => e.type === 'kept')).toBe(false);
    expect(said(s, "keeping ward breaks")).toBe(true);
  });
});
