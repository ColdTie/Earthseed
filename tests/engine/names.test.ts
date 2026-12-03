/** True names (spec 6.3): the deepest scry layer or a crushing duel; spoken, spells at the body skip the wards. */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  createEncounter, currentActor, knownLayers, knowsName, previewCast, scryCost, step, type Action, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));

function playerTurn(seed = SAMPLE_ENCOUNTER.seed): Encounter {
  let s = createEncounter({ ...SAMPLE_ENCOUNTER, seed, rounds: 10 });
  // Solid and elemental like his profile, plus a wind ward so an air push has something to speak past.
  for (const [wardType, pool] of [['solid', 600_000], ['elemental', 300_000], ['wind', 200_000]] as const) {
    s = ok(s, { type: 'setWard', casterId: 'wild', wardType, pool });
  }
  s = ok(s, { type: 'beginCombat' });
  while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return structuredClone(s);
}

describe('learning a name', () => {
  it('is the fifth scry layer, and costs accordingly', () => {
    const s0 = playerTurn();
    const wild = mage(s0, 'wild');
    expect(wild.trueName).toBe('Corvan Ashe');
    expect(TUNING.scry.layers).toBe(5);
    const four = scryCost(wild, 4) * 1.2; // clears four steps even on a bad roll, never five
    let s = ok(s0, { type: 'scry', casterId: 'player', targetId: 'wild', spend: four });
    expect(knownLayers(s, 'player', 'wild').has('name')).toBe(false);
    expect(knowsName(s, 'player', 'wild')).toBe(false);
    s = structuredClone(s);
    s.scried = null;
    mage(s, 'player').energy = mage(s, 'player').maxEnergy;
    s = ok(s, { type: 'scry', casterId: 'player', targetId: 'wild', spend: scryCost(wild, 5) * 1.2 });
    expect(knowsName(s, 'player', 'wild')).toBe(true);
    expect(said(s, 'true name is Corvan Ashe')).toBe(true);
    // Known for the whole fight.
    s = ok(s, { type: 'pass', casterId: 'player' });
    expect(knowsName(s, 'player', 'wild')).toBe(true);
  });

  it('a duel won by a wide margin gives the name up; a narrow one does not', () => {
    const s0 = playerTurn();
    mage(s0, 'player').position = { x: mage(s0, 'wild').position.x - 1.4, y: mage(s0, 'wild').position.y };
    const crushed = ok(s0, { type: 'duel', casterId: 'player', targetId: 'wild', commit: 3_000_000 });
    expect(crushed.events.find((e) => e.type === 'duel')?.winner).toBe('player');
    expect(knowsName(crushed, 'player', 'wild')).toBe(true);
    expect(said(crushed, 'gives up its name')).toBe(true);
    // Barely enough to win: the Wildcaster's Guard is 25 and he stakes a little; 10 points over is not 40.
    const narrow = ok(s0, { type: 'duel', casterId: 'player', targetId: 'wild', commit: 300_000 });
    expect(knowsName(narrow, 'player', 'wild')).toBe(false);
  });
});

describe('speaking a name', () => {
  function named(): Encounter {
    const s = playerTurn();
    ((s.knowledge.player ??= {}).wild ??= {}).name = true;
    return s;
  }

  it('an air push at the named mage goes past "No wind moves me" untouched; a thrown rock does not', () => {
    const s0 = named();
    const pv = previewCast(s0, 'player', ['push'], { power: 0.6, aimAt: 'wild' });
    expect(pv.ok && pv.named).toEqual(['wild']);
    const s = ok(s0, { type: 'cast', casterId: 'player', runes: ['push'], params: { power: 0.6, aimAt: 'wild' } });
    expect(said(s, 'spoken by name, the wards do not answer')).toBe(true);
    expect(s.events.some((e) => e.type === 'named' && e.id === 'wild')).toBe(true);
    const solid = (st: Encounter) => mage(st, 'wild').wards.find((w) => w.type === 'solid')!;
    const wind = (st: Encounter) => mage(st, 'wild').wards.find((w) => w.type === 'wind')!;
    expect(wind(s).pool).toBe(wind(s0).pool);
    // Unnamed, the wind ward answers the same push.
    const plain = ok(playerTurn(), { type: 'cast', casterId: 'player', runes: ['push'], params: { power: 0.6, aimAt: 'wild' } });
    expect(wind(plain).pool).toBeLessThan(wind(s0).pool);
    // A rock is not spoken: the solid ward answers it as ever.
    const rock = ok(s0, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 1, targetIds: ['rock-1'], aimAt: 'wild' } });
    expect(solid(rock).pool).toBeLessThan(solid(s0).pool);
    expect(rock.events.some((e) => e.type === 'named')).toBe(false);
  });

  it('heat on worn metal, spoken, skips the elemental ward and drains the wearer', () => {
    const s0 = named();
    const torc = s0.objects.find((o) => o.id === 'wild-necklace')!;
    const unnamed = playerTurn();
    const cast: Action = { type: 'cast', casterId: 'player', runes: ['heat', 'metal'], params: { power: 1, targetIds: [torc.id] } };
    const a = ok(unnamed, cast);
    const b = ok(s0, cast);
    const elemental = (st: Encounter) => mage(st, 'wild').wards.find((w) => w.type === 'elemental')!;
    expect(elemental(a).pool).toBeLessThan(elemental(unnamed).pool); // the ward took it
    expect(elemental(b).pool).toBe(elemental(s0).pool); // spoken: the ward never answered
    expect(mage(b, 'wild').energy).toBeLessThan(mage(a, 'wild').energy);
  });

  it('only the one who knows the name speaks it', () => {
    const s = named();
    expect(knowsName(s, 'add', 'wild')).toBe(false);
    expect(knowsName(s, 'player', 'add')).toBe(false);
    const pv = previewCast(s, 'player', ['push'], { power: 0.6, aimAt: 'add' });
    expect(pv.ok && pv.named).toEqual([]);
  });
});
