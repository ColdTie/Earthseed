import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { MATERIALS } from '../../src/data/materials';
import { RUNES, type VerbRune } from '../../src/data/runes';
import { BURNING_VILLAGE } from '../../src/data/scenarios/burningVillage';
import {
  addCloud, blowClouds, canSee, checkKnockouts, checkVillagers, createEncounter, crossings, currentActor, douse,
  extinguish, fanFlames, feedSmoke, flare, goalResult, ignite, inRiver, moveVillagers, onRiverIce, previewCast,
  spreadFire, step, targetCandidates, tickClouds, villagerRoute, type Action, type Encounter, type WorldObject,
} from '../../src/engine';
import { dropObject } from '../../src/engine/spells';
import { fireEnergy } from '../../src/engine/fuel';

const R = TUNING.reactions;
const V = TUNING.village;

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The burning village in combat with no wards, on the player's turn. */
function village(seed = BURNING_VILLAGE.seed): Encounter {
  let s = ok(createEncounter({ ...BURNING_VILLAGE, seed }), { type: 'beginCombat' });
  for (let k = 0; k < 4 && currentActor(s)!.id !== 'player'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return s;
}

/** A clean field: no grass, no fire, no clouds. */
function bare(seed?: number): Encounter {
  const s = village(seed);
  s.objects = s.objects.filter((o) => o.kind !== 'grass');
  for (const o of s.objects) delete o.burning;
  s.clouds = [];
  return s;
}

function put(s: Encounter, o: Partial<WorldObject> & { id: string; position: WorldObject['position'] }): WorldObject {
  const full: WorldObject = { kind: 'grass', material: 'grass', mass: 6, temperature: 14, height: 0, speed: 0, heldBy: null, radius: 0.4, ...o };
  s.objects.push(full);
  return full;
}

const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const cast = (s: Encounter, runes: string[], params: Parameters<typeof previewCast>[3]) =>
  ok(s, { type: 'cast', casterId: 'player', runes, params });

describe('clouds', () => {
  it('a cloud blocks sight through it; nothing else does', () => {
    const s = bare();
    expect(canSee(s, { x: -4, y: 0 }, { x: 4, y: 0 })).toBe(true);
    addCloud(s, 'fog', { x: 0, y: 0.5 }, 1, 2);
    expect(canSee(s, { x: -4, y: 0 }, { x: 4, y: 0 })).toBe(false);
    expect(canSee(s, { x: -4, y: 3 }, { x: 4, y: 3 })).toBe(true);
  });
  it('smoke never hides the fire that feeds it', () => {
    const s = bare();
    addCloud(s, 'smoke', { x: 0, y: 0 }, 1, 2, 'log-2');
    expect(canSee(s, { x: -4, y: 0 }, { x: 4, y: 0 }, 'log-2')).toBe(true);
    expect(canSee(s, { x: -4, y: 0 }, { x: 4, y: 0 }, 'tree-2')).toBe(false);
  });
  it('drift with the wind and thin away', () => {
    const s = bare();
    s.wind = { x: 1, y: 0 };
    addCloud(s, 'steam', { x: 0, y: 0 }, 1, 2);
    tickClouds(s);
    expect(s.clouds[0]!.position).toEqual({ x: 1, y: 0 });
    tickClouds(s);
    expect(s.clouds).toHaveLength(0);
  });
  it('a gust shifts clouds in its lane and thins them; clouds outside the lane stay', () => {
    const s = bare();
    const inLane = addCloud(s, 'fog', { x: 2, y: 0 }, 1, 3);
    const aside = addCloud(s, 'fog', { x: 2, y: 6 }, 1, 3);
    expect(blowClouds(s, { x: 0, y: 0 }, { x: 1, y: 0 }, 5, 1, 4)).toBe(1);
    expect(inLane.position.x).toBe(6);
    expect(inLane.rounds).toBe(2);
    expect(aside.position.x).toBe(2);
  });
  it('a gust blows a cloud off the tile', () => {
    const s = bare();
    addCloud(s, 'fog', { x: 10, y: 0 }, 1, 3);
    blowClouds(s, { x: 8, y: 0 }, { x: 1, y: 0 }, 5, 1, 20);
    expect(s.clouds).toHaveLength(0);
  });
  it('burning wood sends smoke downwind; grass does not', () => {
    const s = bare();
    ignite(s, obj(s, 'log-2'), null);
    put(s, { id: 'g', position: { x: -3, y: -3 }, burning: 2 });
    feedSmoke(s);
    expect(s.clouds).toHaveLength(1);
    const c = s.clouds[0]!;
    expect(c.sourceId).toBe('log-2');
    const along = (c.position.x - 6.2) * s.wind.x + (c.position.y - 3.4) * s.wind.y;
    expect(along).toBeGreaterThan(0);
    feedSmoke(s);
    expect(s.clouds).toHaveLength(1);
  });
});

describe('fire', () => {
  it('nothing catches under a wall of held water', () => {
    const s = bare();
    put(s, { id: 'wall', kind: 'water', material: 'water', mass: 400, position: { x: 0.3, y: 0.5 }, height: 3, heldBy: 'player' });
    expect(ignite(s, obj(s, 'bridge'), 'wild')).toBe(false);
    expect(obj(s, 'bridge').burning ?? 0).toBe(0);
    expect(ignite(s, obj(s, 'log-2'), 'wild')).toBe(true);
  });
  it('the spray from held water cools what it stops catching', () => {
    let s = bare();
    put(s, { id: 'wall', kind: 'water', material: 'water', mass: 400, position: { x: 0.3, y: 0.5 }, height: 3, heldBy: 'wild' });
    s = cast(s, ['heat', 'wood'], { power: 1, targetIds: ['bridge'] });
    expect(obj(s, 'bridge').burning ?? 0).toBe(0);
    expect(obj(s, 'bridge').temperature).toBeLessThanOrEqual(R.sprayTemp);
  });
  it('putting out grass leaves ash that cannot catch again; wood can', () => {
    const s = bare();
    const g = put(s, { id: 'g', position: { x: -3, y: -3 } });
    ignite(s, g, null);
    extinguish(s, g);
    expect(g.destroyed).toBe(true);
    expect(ignite(s, g, null)).toBe(false);
    const log = obj(s, 'log-2');
    ignite(s, log, null);
    extinguish(s, log);
    expect(log.destroyed).toBeFalsy();
    expect(log.temperature).toBeLessThan(MATERIALS.wood!.ignitionPoint!);
    expect(ignite(s, log, null)).toBe(true);
  });
  it('spreads only within reach, and more often downwind than upwind', () => {
    let down = 0;
    let up = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = bare(seed);
      s.wind = { x: 1, y: 0 };
      const src = put(s, { id: 'src', position: { x: -4, y: -5 } });
      ignite(s, src, null);
      put(s, { id: 'east', position: { x: -2.6, y: -5 } });
      put(s, { id: 'west', position: { x: -5.4, y: -5 } });
      put(s, { id: 'far', position: { x: -4, y: -1.5 } });
      const lit = spreadFire(s);
      expect(lit).not.toContain('far');
      if (lit.includes('east')) down++;
      if (lit.includes('west')) up++;
    }
    expect(down).toBeGreaterThan(up);
  });
  it('a flare lights every neighbour at once', () => {
    const s = bare();
    const src = put(s, { id: 'src', position: { x: -4, y: -5 } });
    ignite(s, src, null);
    put(s, { id: 'a', position: { x: -2.6, y: -5 } });
    put(s, { id: 'b', position: { x: -5.4, y: -5 } });
    expect(flare(s, src, 'player').sort()).toEqual(['a', 'b']);
  });
  it('a gust carries flames ahead of it, never behind', () => {
    const s = bare();
    const src = put(s, { id: 'src', position: { x: -4, y: -5 } });
    ignite(s, src, null);
    put(s, { id: 'ahead', position: { x: -1.5, y: -5 } });
    put(s, { id: 'behind', position: { x: -6, y: -5 } });
    expect(fanFlames(s, { x: -6, y: -5 }, { x: 1, y: 0 }, 4, 1, 'wild')).toEqual(['ahead']);
  });
  it('douse puts out every fire in reach', () => {
    const s = bare();
    const near = put(s, { id: 'near', position: { x: -4, y: -5 } });
    const far = put(s, { id: 'far', position: { x: 4, y: -5 } });
    ignite(s, near, null);
    ignite(s, far, null);
    expect(douse(s, { x: -4, y: -5 }, 1)).toEqual(['near']);
    expect(far.burning).toBeGreaterThan(0);
  });
});

describe('villagers', () => {
  it('cross by the bridge while it stands; with it gone and no ice there is no way across', () => {
    const s = bare();
    expect(crossings(s).map((c) => c.kind)).toEqual(['bridge']);
    obj(s, 'bridge').destroyed = true;
    expect(crossings(s)).toEqual([]);
    expect(villagerRoute(s, s.villagers[0]!).note).toBe('no way across');
  });
  it('walk up to one step a round toward the bridge', () => {
    const s = bare();
    mage(s, 'wild').position = { x: 6, y: -6 }; // out of the way
    const v = s.villagers[0]!;
    const from = { ...v.position };
    moveVillagers(s);
    expect(v.status).toBe('walking');
    expect(Math.hypot(v.position.x - from.x, v.position.y - from.y)).toBeCloseTo(V.villagerStep, 1);
  });
  it("won't walk into fire: they wait", () => {
    const s = bare();
    const v = s.villagers[0]!;
    const g = put(s, { id: 'g', position: { x: v.position.x - 0.9, y: v.position.y - 0.25 } });
    ignite(s, g, 'wild');
    moveVillagers(s);
    expect(v.status).toBe('waiting');
    expect(v.note).toBe('fire ahead');
  });
  it('fire that reaches a villager means they are lost', () => {
    const s = bare();
    const v = s.villagers[0]!;
    ignite(s, put(s, { id: 'g', position: { ...v.position } }), 'wild');
    checkVillagers(s);
    expect(v.status).toBe('lost');
  });
  it('reach safety on the far bank and the goal is won once enough are safe', () => {
    const s = bare();
    for (let k = 0; k < 6; k++) moveVillagers(s);
    expect(s.villagers.map((v) => v.status)).toEqual(['safe', 'safe', 'safe', 'home']);
    expect(goalResult(s)).toBeNull(); // Hanna is still at home: the crisis isn't over
    s.villagers[3]!.status = 'walking';
    for (let k = 0; k < 6; k++) moveVillagers(s);
    expect(s.villagers.every((v) => v.status === 'safe')).toBe(true);
    expect(goalResult(s)).toEqual({ winner: 'player', reason: 'rescued' });
  });
  it('the goal fails as soon as too few can still make it', () => {
    const s = bare();
    s.villagers[0]!.status = 'lost';
    expect(goalResult(s)).toBeNull();
    s.villagers[1]!.status = 'lost';
    expect(goalResult(s)).toEqual({ winner: 'enemy', reason: 'failed' });
  });
  it('the round limit ends it: enough safe wins, too few loses', () => {
    for (const [safe, want] of [[V.needed, 'rescued'], [V.needed - 1, 'failed']] as const) {
      let s = bare();
      obj(s, 'bridge').destroyed = true;
      s.villagers.forEach((v, k) => { if (k < safe) { v.status = 'safe'; v.position = { x: -8, y: 0 }; } });
      s.goal!.rounds = s.round;
      while (s.phase === 'combat') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
      expect(s.result?.reason).toBe(want);
    }
  });
  it('with the bridge gone, they cross on river ice all the way and never turn back', () => {
    const s = bare();
    obj(s, 'bridge').destroyed = true;
    for (const id of ['river-4', 'river-5']) obj(s, id).temperature = -5;
    s.villagers.forEach((v) => { v.status = 'walking'; });
    const xs = s.villagers.map((v) => [v.position.x]);
    for (let k = 0; k < 6; k++) {
      moveVillagers(s);
      s.villagers.forEach((v, i) => xs[i]!.push(v.position.x));
    }
    expect(s.villagers.map((v) => v.status)).toEqual(['safe', 'safe', 'safe', 'safe']);
    for (const row of xs) for (let k = 1; k < row.length; k++) expect(row[k]!).toBeLessThanOrEqual(row[k - 1]! + 1e-9);
  });
  it('villagers held at the same crossing stand apart, not on one spot', () => {
    const s = bare();
    ignite(s, obj(s, 'bridge'), 'wild');
    for (let k = 0; k < 4; k++) moveVillagers(s);
    const [a, b, c] = s.villagers.map((v) => v.position);
    for (const [p, q] of [[a!, b!], [b!, c!], [a!, c!]] as const) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(V.villagerSpacing * 0.9);
  });
  it('walk around a mage in the way, never through him', () => {
    const s = bare();
    const v = s.villagers[0]!;
    const to = villagerRoute(s, v).points[0]!;
    mage(s, 'wild').position = { x: (v.position.x + to.x) / 2, y: (v.position.y + to.y) / 2 };
    let closest = Infinity;
    for (let k = 0; k < 6; k++) {
      moveVillagers(s);
      closest = Math.min(closest, Math.hypot(v.position.x - mage(s, 'wild').position.x, v.position.y - mage(s, 'wild').position.y));
    }
    expect(v.status).toBe('safe');
    expect(closest).toBeGreaterThanOrEqual(TUNING.movement.bodyRadius * 2 - 1e-9);
  });
  it('stopped partway by fire, a villager is waiting, not walking', () => {
    const s = bare();
    const v = s.villagers[0]!;
    const to = villagerRoute(s, v).points[0]!;
    const d = Math.hypot(to.x - v.position.x, to.y - v.position.y);
    const at = { x: v.position.x + ((to.x - v.position.x) / d) * 2.2, y: v.position.y + ((to.y - v.position.y) / d) * 2.2 };
    ignite(s, put(s, { id: 'g', position: at }), 'wild');
    const from = { ...v.position };
    moveVillagers(s);
    expect(Math.hypot(v.position.x - from.x, v.position.y - from.y)).toBeGreaterThan(0.3);
    expect(v.status).toBe('waiting');
    expect(v.note).toBe('fire ahead');
  });
});

describe('the river', () => {
  it('a frozen strip carries walkers and becomes a crossing', () => {
    let s = bare();
    const strip = obj(s, 'river-4');
    expect(inRiver(s, strip.position)).toBe(true);
    s = cast(s, ['cool', 'water'], { power: 0.2, targetIds: ['river-4'] });
    const ice = obj(s, 'river-4');
    expect(ice.temperature).toBeLessThan(0);
    expect(onRiverIce(s, ice.position)).toBe(true);
    expect(inRiver(s, ice.position)).toBe(false);
    expect(crossings(s).some((c) => c.kind === 'ice')).toBe(true);
  });
  it('a frozen strip is a band from bank to bank: no water at its edges', () => {
    const s = bare();
    const strip = obj(s, 'river-5');
    strip.temperature = -5;
    for (let x = strip.position.x - 1.8; x <= strip.position.x + 1.8; x += 0.1) {
      for (const dy of [-0.7, 0, 0.7]) expect(inRiver(s, { x, y: strip.position.y + dy })).toBe(false);
    }
    expect(inRiver(s, { x: strip.position.x, y: strip.position.y + V.riverStripLength })).toBe(true);
  });
  it('freezing a strip costs a fraction of the player, not all of them', () => {
    const pv = previewCast(bare(), 'player', ['cool', 'water'], { power: 0.2, targetIds: ['river-4'] });
    expect(pv.ok).toBe(true);
    if (pv.ok) expect(pv.price.total).toBeLessThan(V.playerEnergy * 0.5);
  });
  it('thawing ice drops whoever stands on it into the river', () => {
    let s = bare();
    s = cast(s, ['cool', 'water'], { power: 0.2, targetIds: ['river-4'] });
    mage(s, 'wild').position = { ...obj(s, 'river-4').position };
    s = ok(s, { type: 'pass', casterId: 'player' }); // end the turn
    s = ok(s, { type: 'pass', casterId: 'wild' });
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    mage(s, 'wild').position = { ...obj(s, 'river-4').position };
    s = cast(s, ['heat', 'water'], { power: 0.4, targetIds: ['river-4'] });
    expect(s.log.some((l) => l.text === 'The river ice melts.')).toBe(true);
    expect(mage(s, 'wild').soakedTurns).toBeGreaterThan(0);
  });
});

describe('falling things', () => {
  it('no ward stops what falls on you', () => {
    const s = bare();
    const wild = mage(s, 'wild');
    wild.wards = [{ id: 'w', type: 'object', pool: 1e9, source: { kind: 'caster' }, broken: false }];
    const before = wild.energy;
    const rock = obj(s, 'rock-2');
    rock.position = { ...wild.position };
    rock.height = 3;
    rock.heldBy = 'player';
    dropObject(s, rock, mage(s, 'player'));
    expect(wild.wards[0]!.pool).toBe(1e9);
    expect(wild.energy).toBeLessThan(before);
    expect(rock.height).toBe(0);
  });
  it('dropped river water soaks, puts out fires and flows home', () => {
    const s = bare();
    const water = obj(s, 'river-4');
    const home = { ...water.home! };
    const wild = mage(s, 'wild');
    const g = put(s, { id: 'g', position: { x: wild.position.x + 0.5, y: wild.position.y } });
    ignite(s, g, 'wild');
    water.position = { ...wild.position };
    water.height = 3;
    dropObject(s, water, mage(s, 'player'));
    expect(wild.soakedTurns).toBeGreaterThan(0);
    expect(g.burning).toBe(0);
    expect(water.position).toEqual(home);
  });
});

describe('the raider flees', () => {
  it('below its flee line it leaves the field', () => {
    const s = bare();
    const wild = mage(s, 'wild');
    wild.energy = V.wildEnergy * 0.59;
    checkKnockouts(s);
    expect(wild.knockedOut).toBe('fled');
  });
  it('above it, it stays', () => {
    const s = bare();
    mage(s, 'wild').energy = V.wildEnergy * 0.61;
    checkKnockouts(s);
    expect(mage(s, 'wild').knockedOut).toBeFalsy();
  });
});

describe('new runes', () => {
  it('fire cannot be lifted', () => {
    const s = village();
    const pv = previewCast(s, 'player', ['lift', 'fire'], { power: 0.5 });
    expect(pv.ok).toBe(false);
  });
  it('wide costs more than plain, narrow less', () => {
    const s = bare();
    const at = { x: -3, y: 0 };
    const price = (runes: string[]) => {
      const pv = previewCast(s, 'player', runes, { power: 0.5, at });
      if (!pv.ok) throw new Error(pv.error);
      return pv.price.total;
    };
    const plain = price(['cool', 'air']);
    expect(price(['cool', 'air', 'wide'])).toBeGreaterThan(plain);
    expect(price(['cool', 'air', 'narrow'])).toBeLessThan(plain);
  });
  it('cooling the air makes fog that hides what is behind it', () => {
    let s = bare();
    s = cast(s, ['cool', 'air'], { power: 0.5, at: { x: 3, y: 1 } });
    expect(s.clouds.some((c) => c.kind === 'fog')).toBe(true);
    expect(canSee(s, mage(s, 'player').position, { x: 3, y: 1 })).toBe(false);
  });
  it('boiling water raises steam', () => {
    let s = bare();
    s = cast(s, ['heat', 'water'], { power: 1, targetIds: ['puddle-1'] });
    expect(s.clouds.some((c) => c.kind === 'steam' && c.sourceId === 'puddle-1')).toBe(true);
  });
  it('the last spell each caster cast is remembered (the AI avoids repeating it)', () => {
    const s = cast(bare(), ['cool', 'air'], { power: 0.2, at: { x: 3, y: 1 } });
    expect(s.lastCast.player).toBeDefined();
  });
});

describe('the scenario', () => {
  it('starts with fire on the far meadow and villagers on the east bank', () => {
    const s = village();
    expect(s.objects.some((o) => o.kind === 'grass' && o.burning)).toBe(true);
    expect(s.villagers).toHaveLength(4);
    expect(s.villagers.find((v) => v.name === 'Hanna')!.status).toBe('home');
    expect(s.beats.map((b) => b.round)).toEqual([2, 3, 4]);
    expect(s.goal).toMatchObject({ needed: V.needed, rounds: V.rounds });
    expect(R.sprayTemp).toBeLessThan(R.scaldTemp);
  });
});

describe('throwing a thing at a spot', () => {
  const onBridge = { x: 0.3, y: 0 };
  it('river water thrown onto the burning bridge puts it out and flows home', () => {
    let s = bare();
    ignite(s, obj(s, 'bridge'), 'wild');
    const home = { ...obj(s, 'river-4').position };
    const pv = previewCast(s, 'player', ['push', 'water'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    expect(pv.ok && pv.landings).toEqual([{ id: 'river-4', from: home, to: onBridge, short: false }]);
    expect(pv.ok && pv.extinguishes).toContain('bridge');
    s = cast(s, ['push', 'water'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    expect(obj(s, 'bridge').burning).toBe(0);
    expect(obj(s, 'river-4').position).toEqual(home);
    expect(s.log.some((l) => l.text.includes('splashes down on the wooden bridge and puts out the fire on the wooden bridge'))).toBe(true);
  });
  it('without the speed to reach, it falls short (v²/g)', () => {
    const s = bare();
    const pv = previewCast(s, 'player', ['push', 'stone'], { power: 0, targetIds: ['rock-1'], at: { x: 8, y: -1 } });
    if (!pv.ok) throw new Error(pv.error);
    const land = pv.landings[0]!;
    expect(land.short).toBe(true);
    const push = RUNES.find((r) => r.id === 'push') as VerbRune;
    const speed = push.power.min; // push at power 0
    expect(Math.hypot(land.to.x - land.from.x, land.to.y - land.from.y)).toBeCloseTo((speed * speed) / TUNING.physics.gravity);
  });
  it('a stone thrown at a spot lands there, but never inside a mage', () => {
    let s = bare();
    s = cast(s, ['push', 'stone'], { power: 0.6, targetIds: ['rock-1'], at: { x: -2, y: -3 } });
    expect(obj(s, 'rock-1').position).toEqual({ x: -2, y: -3 });
    let t = bare();
    const wild = mage(t, 'wild').position;
    t = cast(t, ['push', 'stone'], { power: 0.6, targetIds: ['rock-2'], at: { ...wild } });
    const rock = obj(t, 'rock-2');
    expect(Math.hypot(rock.position.x - wild.x, rock.position.y - wild.y)).toBeGreaterThan(TUNING.movement.bodyRadius - 1e-9);
  });
  it('a pushed thing now asks where it goes', () => {
    const s = bare();
    expect(targetCandidates(s, 'player', ['push', 'water']).wantsSpot).toBe(true);
    expect(targetCandidates(s, 'player', ['push']).targets.some((t) => t.id.startsWith('grass-'))).toBe(false);
  });
});

describe('fuel: a fire pays', () => {
  const onBridge = { x: 0.3, y: 0 };
  const burningBridge = () => {
    const s = bare();
    ignite(s, obj(s, 'bridge'), 'wild');
    return s;
  };
  it('the burning bridge pays to throw the river onto itself', () => {
    const s = burningBridge();
    const runes = ['push', 'water', 'fuel'];
    const pv = previewCast(s, 'player', runes, { power: 0.5, targetIds: ['river-4'], at: onBridge });
    if (!pv.ok) throw new Error(pv.error);
    expect(pv.fuel?.id).toBe('bridge');
    expect(pv.fuel!.amount).toBeCloseTo(pv.price.total);
    expect(pv.payNow).toBeCloseTo(0);
    expect(pv.energyAfter).toBeCloseTo(pv.energyBefore);
    expect(pv.extinguishes).toContain('bridge');
    const after = cast(s, runes, { power: 0.5, targetIds: ['river-4'], at: onBridge });
    expect(mage(after, 'player').energy).toBeCloseTo(mage(s, 'player').energy);
    expect(obj(after, 'bridge').burning).toBe(0);
  });
  it('the fire cools by the heat drawn, and the caster pays what it cannot', () => {
    const s = burningBridge();
    const heat = fireEnergy(obj(s, 'bridge'));
    expect(heat).toBeGreaterThan(0);
    const pv = previewCast(s, 'player', ['cool', 'water', 'fuel'], { power: 0.2, targetIds: ['river-4'] });
    if (!pv.ok) throw new Error(pv.error);
    expect(pv.price.total).toBeGreaterThan(heat);
    expect(pv.fuel!.amount).toBeCloseTo(heat);
    expect(pv.payNow).toBeCloseTo(pv.price.total - heat);
    // Drawing all its heat puts the fire out.
    expect(pv.extinguishes).toContain('bridge');
  });
  it('a fire that is not burning gives nothing; with no fire in reach the spell fails', () => {
    const s = bare();
    expect(fireEnergy(obj(s, 'bridge'))).toBe(0);
    const pv = previewCast(s, 'player', ['push', 'water', 'fuel'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    expect(pv.ok).toBe(false);
  });
  it('fuel and slowly cannot be combined', () => {
    const pv = previewCast(burningBridge(), 'player', ['push', 'water', 'slowly', 'fuel'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    expect(pv.ok).toBe(false);
  });
  it('a fire-paid spell triggers no Quick Recovery', () => {
    const pv = previewCast(burningBridge(), 'player', ['push', 'water', 'fuel'], { power: 1, targetIds: ['river-4'], at: onBridge });
    expect(pv.ok && pv.refund).toBe(0);
  });
  it('the source can be named; the fire must be in reach', () => {
    const s = burningBridge();
    ignite(s, obj(s, 'log-1'), 'wild');
    const pv = previewCast(s, 'player', ['push', 'water', 'fuel'], { power: 0.5, targetIds: ['river-4'], at: onBridge, sourceId: 'log-1' });
    expect(pv.ok && pv.fuel?.id).toBe('log-1');
    const far = previewCast(s, 'player', ['push', 'water', 'fuel'], { power: 0.5, targetIds: ['river-4'], at: onBridge, sourceId: 'tree-2' });
    expect(far.ok).toBe(false);
  });
});
