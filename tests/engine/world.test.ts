import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../../src/data/materials';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  createEncounter, currentActor, inRiver, previewCast, standingOnIce, step, targetCandidates,
  thermalCost, toppleCost, toVael, wasteMultiplier, type Action, type Encounter,
} from '../../src/engine';

const W = TUNING.world;

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The village encounter in combat, on the player's turn, with no wards. */
function village(seed = SAMPLE_ENCOUNTER.seed): Encounter {
  let s = ok(createEncounter({ ...SAMPLE_ENCOUNTER, seed }), { type: 'beginCombat' });
  return playerTurn(s);
}

function playerTurn(s: Encounter): Encounter {
  let state = s;
  for (let k = 0; k < 10 && state.phase === 'combat' && currentActor(state)!.id !== 'player'; k++) {
    state = ok(state, { type: 'pass', casterId: currentActor(state)!.id });
  }
  return state;
}

const cast = (s: Encounter, runes: string[], params: Parameters<typeof previewCast>[3]) =>
  ok(s, { type: 'cast', casterId: 'player', runes, params });
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;

describe('fire', () => {
  it('heating wood prices only the small spot that has to catch', () => {
    const s = village();
    const pv = previewCast(s, 'player', ['heat', 'wood'], { power: 1, targetIds: ['bridge'] });
    const spot = thermalCost(MATERIALS.wood!, MATERIALS.wood!.ignitionMass!, 12, 312) * TUNING.physics.heatScale;
    expect(pv.ok && pv.price.physics).toBeCloseTo(spot);
  });
  it('wood that reaches its ignition point catches; less heat does not', () => {
    const lit = cast(village(), ['heat', 'wood'], { power: 1, targetIds: ['log-1'] });
    expect(obj(lit, 'log-1').burning).toBe(W.fireRounds);
    const warm = cast(village(), ['heat', 'wood'], { power: 0.3, targetIds: ['log-1'] });
    expect(obj(warm, 'log-1').burning ?? 0).toBe(0);
  });
  it('burns for a few rounds, then is gone; a burned bridge stops covering the river', () => {
    let s = cast(village(), ['heat', 'wood'], { power: 1, targetIds: ['bridge'] });
    const start = s.round;
    while (s.phase === 'combat' && s.round < start + W.fireRounds) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(obj(s, 'bridge').destroyed).toBe(true);
    expect(inRiver(s, { x: 0.3, y: 0 })).toBe(true);
    expect(inRiver(village(), { x: 0.3, y: 0 })).toBe(false);
    expect(targetCandidates(s, 'player', ['heat', 'wood']).targets.map((t) => t.id)).not.toContain('bridge');
  });
  it('a mage next to a fire is scorched at the start of their turn, wards or not', () => {
    let s = village();
    s = structuredClone(s);
    const wild = mage(s, 'wild');
    wild.wards.push({ id: 'w', type: 'elemental', pool: 50_000, source: { kind: 'caster' }, broken: false });
    obj(s, 'log-2').position = { ...wild.position };
    s = cast(s, ['heat', 'wood'], { power: 1, targetIds: ['log-2'] });
    expect(s.log.some((l) => l.text.includes('Wildcaster is scorched'))).toBe(true);
    expect(mage(s, 'wild').wards[0]!.pool).toBe(50_000);
  });
  it('cooling a fire below its ignition point puts it out', () => {
    let s = cast(village(), ['heat', 'wood'], { power: 1, targetIds: ['log-1'] });
    s = playerTurn(s);
    s = cast(s, ['cool', 'wood'], { power: 1, targetIds: ['log-1'] });
    expect(obj(s, 'log-1').burning).toBe(0);
  });
});

describe('falling trees', () => {
  it('costs the work to tip it over', () => {
    const s = village();
    const pv = previewCast(s, 'player', ['push', 'wood'], { power: 0.2, targetIds: ['tree-1'] });
    expect(pv.ok && pv.price.physics).toBeCloseTo(toppleCost(140, 2.8));
  });
  it('falls away from the caster and becomes a log', () => {
    const s0 = village();
    const s = cast(s0, ['push', 'wood'], { power: 0.2, targetIds: ['tree-1'] });
    const t = obj(s, 'tree-1');
    expect(t.kind).toBe('log');
    expect(t.fallLength).toBeUndefined();
    const before = obj(s0, 'tree-1').position;
    const p = mage(s0, 'player').position;
    const away = (t.position.x - before.x) * (before.x - p.x) + (t.position.y - before.y) * (before.y - p.y);
    expect(away).toBeGreaterThan(0);
  });
  it('hits a mage in the fall line; the object ward takes it', () => {
    let s = structuredClone(village());
    const add = mage(s, 'add');
    add.wards = [{ id: 'w', type: 'object', pool: 50_000, source: { kind: 'caster' }, broken: false }];
    // Stand the add just past tree-2, in line with the aim.
    obj(s, 'tree-2').position = { x: add.position.x - 1.5, y: add.position.y };
    s = cast(s, ['push', 'wood'], { power: 0.2, targetIds: ['tree-2'], aimAt: 'add' });
    expect(mage(s, 'add').wards[0]!.pool).toBeLessThan(50_000);
    expect(s.log.some((l) => l.text.includes('falling dead oak hits'))).toBe(true);
  });
  it('the bridge cannot be pushed or lifted', () => {
    const s = village();
    expect(previewCast(s, 'player', ['push', 'wood'], { power: 1, targetIds: ['bridge'] }).ok).toBe(false);
    expect(targetCandidates(s, 'player', ['lift', 'wood']).targets.map((t) => t.id)).not.toContain('bridge');
    expect(targetCandidates(s, 'player', ['heat', 'wood']).targets.map((t) => t.id)).toContain('bridge');
  });
});

describe('the river', () => {
  /** Put the add right by the river bank and shove them across it. */
  function dunk(seed: number) {
    let s = structuredClone(village(seed));
    obj(s, 'bridge').destroyed = true; // no bridge to land on
    mage(s, 'add').position = { x: 2.0, y: -3 };
    mage(s, 'player').position = { x: 5.5, y: -3 };
    return cast(s, ['push'], { power: 0.45, aimAt: 'add' });
  }
  it('dunks a mage shoved into the water and leaves them Soaked', () => {
    let caught = 0;
    let missed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = dunk(seed);
      const add = mage(s, 'add');
      expect(add.soakedTurns).toBe(W.soakedTurns);
      expect(inRiver(s, add.position)).toBe(false);
      if (s.log.some((l) => l.text.includes('The current catches'))) {
        caught++;
        expect(add.energy).toBeLessThan(add.maxEnergy);
      } else {
        missed++;
        expect(s.log.some((l) => l.text.includes('scrambles out'))).toBe(true);
      }
    }
    expect(caught).toBeGreaterThan(0);
    expect(missed).toBeGreaterThan(0);
  });
  it('the roll is the same for the same seed', () => {
    expect(mage(dunk(5), 'add').position).toEqual(mage(dunk(5), 'add').position);
  });
  it('the preview does not reveal the roll', () => {
    let s = structuredClone(village(3));
    obj(s, 'bridge').destroyed = true;
    mage(s, 'add').position = { x: 2.0, y: -3 };
    mage(s, 'player').position = { x: 5.5, y: -3 };
    const pv = previewCast(s, 'player', ['push'], { power: 0.45, aimAt: 'add' });
    expect(pv.ok && pv.plunges).toEqual(['add']);
    expect(pv.ok && pv.knockouts).toEqual([]);
    const move = pv.ok ? pv.moves.find((m) => m.id === 'add') : null;
    expect(move && inRiver(s, move.to)).toBe(true);
  });
  it('the bridge keeps people out of the water', () => {
    expect(inRiver(village(), { x: 0.3, y: 0.2 })).toBe(false);
  });
});

describe('Soaked', () => {
  it('adds waste on the next turn only; physics never changes', () => {
    const s = structuredClone(village());
    const p = mage(s, 'player');
    const dry = previewCast(s, 'player', ['lift', 'stone'], { power: 0.2, targetIds: ['rock-1'] });
    const base = wasteMultiplier(p);
    p.soakedTurns = 1;
    expect(wasteMultiplier(p)).toBeCloseTo(base + W.soakedWaste);
    const wet = previewCast(s, 'player', ['lift', 'stone'], { power: 0.2, targetIds: ['rock-1'] });
    expect(wet.ok && dry.ok && wet.price.physics).toBeCloseTo(dry.ok ? dry.price.physics : 0);
    expect(wet.ok && dry.ok && wet.price.total).toBeGreaterThan(dry.ok ? dry.price.total : 0);
    const after = ok(s, { type: 'pass', casterId: 'player' });
    expect(mage(after, 'player').soakedTurns).toBe(0);
  });
});

describe('ice', () => {
  it('a puddle cooled below 0 °C freezes and stays frozen', () => {
    let s = cast(village(), ['cool', 'water'], { power: 0.2, targetIds: ['puddle-2'] });
    expect(obj(s, 'puddle-2').temperature).toBeLessThan(0);
    expect(standingOnIce(s, mage(s, 'wild').position)).toBe(true);
    for (let k = 0; k < 6 && s.phase === 'combat'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(obj(s, 'puddle-2').temperature).toBeLessThan(0);
  });
  it('a mage on ice slides much farther from the same push', () => {
    const grass = cast(village(), ['push'], { power: 0.5, aimAt: 'wild' });
    let iced = structuredClone(village());
    obj(iced, 'puddle-2').temperature = -5;
    iced = cast(iced, ['push'], { power: 0.5, aimAt: 'wild' });
    const start = mage(village(), 'wild').position;
    const d = (s: Encounter) => Math.hypot(mage(s, 'wild').position.x - start.x, mage(s, 'wild').position.y - start.y);
    expect(d(iced)).toBeGreaterThan(d(grass) * 3);
  });
  it('freezing a puddle is cheap at vael scale', () => {
    const pv = previewCast(village(), 'player', ['cool', 'water'], { power: 0.2, targetIds: ['puddle-2'] });
    expect(pv.ok && toVael(pv.price.total)).toBeLessThan(1);
  });
});

describe('worn metal', () => {
  it('heating an enemy bracelet is cheap and lands as heat on the wearer', () => {
    const s0 = village();
    const pv = previewCast(s0, 'player', ['heat', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(pv.ok && pv.price.total).toBeLessThan(mage(s0, 'player').maxEnergy * 0.15);
    const s = cast(s0, ['heat', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(s.harm.player).toBeGreaterThan(0); // a nuisance: regen can cover it by the Wildcaster's next turn
    expect(s.log.some((l) => l.text.startsWith('The searing iron torc hits Wildcaster'))).toBe(true);
  });
  it('the elemental ward takes it first', () => {
    let s = structuredClone(village());
    mage(s, 'wild').wards = [{ id: 'w', type: 'elemental', pool: 1_000_000, source: { kind: 'caster' }, broken: false }];
    const before = mage(s, 'wild').energy;
    s = cast(s, ['heat', 'metal'], { power: 1, targetIds: ['wild-necklace'] });
    expect(mage(s, 'wild').wards[0]!.pool).toBeLessThan(1_000_000);
    expect(mage(s, 'wild').energy).toBe(before);
  });
  it('your own jewelry is never a target, and worn items cannot be thrown', () => {
    const s = village();
    const heat = targetCandidates(s, 'player', ['heat', 'metal']).targets.map((t) => t.id);
    expect(heat).toContain('wild-necklace');
    expect(heat).not.toContain('player-bracelet');
    expect(targetCandidates(s, 'player', ['push', 'metal']).targets).toEqual([]);
  });
  it('worn items move with their wearer', () => {
    const s = cast(village(), ['push'], { power: 0.8, aimAt: 'wild' });
    expect(obj(s, 'wild-necklace').position).toEqual(mage(s, 'wild').position);
  });
});
