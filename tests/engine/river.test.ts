/**
 * Holding the river (spec 3.4, Milestone 10): "stop water" holds flowing strips still,
 * drains every turn, and lets go as a surge downstream.
 */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { BURNING_VILLAGE } from '../../src/data/scenarios';
import { TUNING } from '../../src/data/tuning';
import {
  createEncounter, currentActor, heldStripAt, holdFlowCost, inRiver, isFrozen, isHeldStill, previewCast, riverPlunge, step, toVael,
  type Action, type Encounter,
} from '../../src/engine';

const W = TUNING.world;

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));

function village(setup = SAMPLE_ENCOUNTER, mutate?: (s: Encounter) => void): Encounter {
  let s = ok(createEncounter(setup), { type: 'beginCombat' });
  while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s = structuredClone(s);
  mutate?.(s);
  return s;
}
const cast = (s: Encounter, runes: string[], params: Parameters<typeof previewCast>[3], casterId = 'player') =>
  ok(s, { type: 'cast', casterId, runes, params });
function nextPlayerTurn(s: Encounter): Encounter {
  if (currentActor(s)?.id === 'player') s = ok(s, { type: 'pass', casterId: 'player' });
  while (s.phase === 'combat' && currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return s;
}

// The river runs south to north: river-1 is upstream, river-7 downstream. river-4 is under the bridge.
const UP = 'river-2';
const DOWN = 'river-5';

describe('"stop water" on a strip holds the river', () => {
  it('holds the strip still, costs a few vael, and drains every turn until released', () => {
    const s0 = village();
    const p = previewCast(s0, 'player', ['stop', 'water'], { power: 0, targetIds: [UP] });
    expect(p.ok && p.holds).toEqual([UP]);
    expect(p.ok && p.price.total).toBeGreaterThanOrEqual(holdFlowCost());
    expect(toVael(holdFlowCost())).toBeCloseTo(1.2, 1);
    expect(p.ok && toVael(p.price.total)).toBeLessThan(5);
    const s = cast(s0, ['stop', 'water'], { power: 0, targetIds: [UP] });
    expect(isHeldStill(obj(s, UP))).toBe(true);
    expect(obj(s, UP).heldBy).toBe('player');
    expect(said(s, 'holds the river strip still')).toBe(true);
    const hold = mage(s, 'player').sustained[0]!;
    expect(hold.targetIds).toEqual([UP]);
    expect(p.ok && hold.upkeep).toBeCloseTo((p.ok ? p.price.total : 0) * TUNING.spells.sustainUpkeepShare, -2);
    // Next turn: upkeep is paid (compared with the same turn without the hold, regen and all).
    const control = structuredClone(s);
    mage(control, 'player').sustained = [];
    const s2 = nextPlayerTurn(s);
    expect(said(s2, `holds "stop water"`)).toBe(true);
    expect(mage(nextPlayerTurn(control), 'player').energy - mage(s2, 'player').energy).toBeCloseTo(hold.upkeep, -2);
    expect(isHeldStill(obj(s2, UP))).toBe(true);
  });

  it('held water has no current: a mage dunked in it only wades out', () => {
    const s = cast(village(), ['stop', 'water'], { power: 0, targetIds: [UP] });
    const strip = obj(s, UP);
    for (let seed = 1; seed <= 12; seed++) {
      const t = structuredClone(s);
      t.rng = createEncounter({ ...SAMPLE_ENCOUNTER, seed }).rng;
      const add = mage(t, 'add');
      add.position = { ...strip.position };
      expect(heldStripAt(t, add.position)).not.toBeNull();
      const energy = add.energy;
      riverPlunge(t, add, { x: 1, y: 0 }, 'player');
      expect(add.energy).toBe(energy);
      expect(said(t, 'wades out of the held water')).toBe(true);
      expect(inRiver(t, add.position)).toBe(false);
      expect(add.soakedTurns).toBe(W.soakedTurns);
    }
  });

  it('the vague spell holds the whole river: every strip in range, and the preview says so', () => {
    const s0 = village();
    const p = previewCast(s0, 'player', ['stop', 'water'], { power: 0 });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.holds).toHaveLength(7);
    expect(p.touches).toEqual(expect.arrayContaining(['puddle-1', 'barrel-1', 'river-1', 'river-7']));
    expect(toVael(p.price.total)).toBeGreaterThan(15);
    const s = cast(s0, ['stop', 'water'], { power: 0 });
    expect(s.objects.filter(isHeldStill)).toHaveLength(7);
    expect(mage(s, 'player').sustained[0]!.targetIds).toHaveLength(7);
    expect(toVael(mage(s, 'player').sustained[0]!.upkeep)).toBeGreaterThan(4);
  });
});

describe('letting go: the surge', () => {
  /** The player holds the upstream strip; ice downstream with the Wildcaster on it, ice upstream with the hedge mage on it. */
  function heldRiver(): Encounter {
    return cast(village(SAMPLE_ENCOUNTER, (x) => {
      obj(x, DOWN).temperature = -5;
      obj(x, 'river-1').temperature = -5;
      mage(x, 'wild').position = { ...obj(x, DOWN).position };
      mage(x, 'add').position = { ...obj(x, 'river-1').position };
    }), ['stop', 'water'], { power: 0, targetIds: [UP] });
  }

  it('releasing smashes the ice downstream, sweeps whoever stood on it, and spares upstream', () => {
    const s = heldRiver();
    const wildEnergy = mage(s, 'wild').energy;
    const addEnergy = mage(s, 'add').energy;
    const s2 = nextPlayerTurn(s);
    const r = ok(s2, { type: 'release', casterId: 'player', sustainedId: mage(s2, 'player').sustained[0]!.id });
    expect(said(r, 'The river surges free')).toBe(true);
    expect(said(r, 'smashes the ice on the river strip')).toBe(true);
    expect(isFrozen(obj(r, DOWN))).toBe(false);
    expect(obj(r, DOWN).temperature).toBe(W.riverTemperature);
    expect(isHeldStill(obj(r, UP))).toBe(false);
    expect(obj(r, UP).heldBy).toBeNull();
    // The Wildcaster is swept: the surge always catches.
    const wild = mage(r, 'wild');
    expect(wildEnergy - wild.energy).toBeGreaterThanOrEqual(W.riverSurgeDamage * 0.99);
    expect(inRiver(r, wild.position)).toBe(false);
    expect(wild.soakedTurns).toBe(W.soakedTurns);
    expect(said(r, 'The surge sweeps Wildcaster downstream')).toBe(true);
    // Upstream ice and the mage on it are untouched.
    expect(isFrozen(obj(r, 'river-1'))).toBe(true);
    expect(mage(r, 'add').energy).toBeGreaterThanOrEqual(addEnergy - 1);
    expect(mage(r, 'add').position).toEqual(obj(r, 'river-1').position);
    expect(mage(r, 'player').sustained).toHaveLength(0);
    expect(r.harm.player).toBeGreaterThan(0);
  });

  it('a holder who collapses lets the river go the same way', () => {
    const s = heldRiver();
    const t = structuredClone(s);
    // An upkeep the player cannot meet: they collapse at the start of their turn and the river surges.
    mage(t, 'player').sustained[0]!.upkeep = mage(t, 'player').maxEnergy * 2;
    const r = nextPlayerTurn(t);
    expect(mage(r, 'player').knockedOut).toBe('collapse');
    expect(said(r, 'The river surges free')).toBe(true);
    expect(isFrozen(obj(r, DOWN))).toBe(false);
    expect(said(r, 'The surge sweeps Wildcaster downstream')).toBe(true);
  });

  it('villagers crossing the ice downstream are swept off it', () => {
    const s0 = village(BURNING_VILLAGE.setup, (x) => { obj(x, DOWN).temperature = -5; });
    const s = cast(s0, ['stop', 'water'], { power: 0, targetIds: [UP] });
    const s2 = structuredClone(nextPlayerTurn(s));
    // A villager is halfway over the ice when the river is let go.
    const v = s2.villagers[0]!;
    v.state = 'crossing';
    v.position = { ...obj(s2, DOWN).position };
    const r = ok(s2, { type: 'release', casterId: 'player', sustainedId: mage(s2, 'player').sustained[0]!.id });
    expect(r.villagers[0]!.state).toBe('hurt');
    expect(said(r, 'is swept off the ice')).toBe(true);
  });

  it('a lifted water wall is not a held strip, and a frozen strip cannot be held', () => {
    const s0 = village();
    const wall = cast(s0, ['lift', 'water'], { power: 0.5, targetIds: [UP] });
    expect(isHeldStill(obj(wall, UP))).toBe(false);
    const iced = village(SAMPLE_ENCOUNTER, (x) => { obj(x, UP).temperature = -5; });
    const p = previewCast(iced, 'player', ['stop', 'water'], { power: 0, targetIds: [UP] });
    expect(p.ok && p.holds).toEqual([]);
  });
});
