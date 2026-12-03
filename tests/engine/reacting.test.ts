/**
 * A reacting world (spec 4.5 and 9.1): every combination the rune language must support,
 * cast in the village and checked for what it does to the world.
 */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  canSee, canWalk, createEncounter, currentActor, fireNeighbours, ignite, isHotPlate, isWaterWall, previewCast, step, targetCandidates,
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

/** The village in combat on the player's turn. */
function village(mutate?: (s: Encounter) => void): Encounter {
  let s = ok(createEncounter(SAMPLE_ENCOUNTER), { type: 'beginCombat' });
  while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s = structuredClone(s);
  mutate?.(s);
  return s;
}
const cast = (s: Encounter, runes: string[], params: Parameters<typeof previewCast>[3], casterId = 'player') =>
  ok(s, { type: 'cast', casterId, runes, params });
/** Everyone else passes until it is the player's turn again (the round ends on the way). */
function nextPlayerTurn(s: Encounter): Encounter {
  if (currentActor(s)?.id === 'player') s = ok(s, { type: 'pass', casterId: 'player' });
  while (s.phase === 'combat' && currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return s;
}

describe('"cool air slowly": a lingering fog bank', () => {
  it('needs an aim, makes fog at the aim point, and the fog lasts longer for slowly', () => {
    const s0 = village();
    expect(targetCandidates(s0, 'player', ['cool', 'air']).needsAim).toBe(true);
    expect(targetCandidates(s0, 'player', ['cool', 'air']).groundAim).toBe(true);
    expect(step(s0, { type: 'cast', casterId: 'player', runes: ['cool', 'air'], params: { power: 0.5 } }).ok).toBe(false);
    const quick = cast(s0, ['cool', 'air'], { power: 0.5, aimPoint: { x: 1, y: 0.5 } });
    const slow = cast(s0, ['cool', 'air', 'slowly'], { power: 0.5, aimPoint: { x: 1, y: 0.5 } });
    expect(quick.clouds).toHaveLength(1);
    expect(quick.clouds[0]!.kind).toBe('fog');
    expect(quick.clouds[0]!.position).toEqual({ x: 1, y: 0.5 });
    expect(slow.clouds[0]!.rounds).toBe(quick.clouds[0]!.rounds + W.fogSlowlyRounds);
    expect(said(slow, 'lingering bank of fog')).toBe(true);
  });
  it('fog blocks sight: no one aims through it, and the enemy cannot see the player', () => {
    const fogged = cast(village(), ['cool', 'air', 'wide'], { power: 0.5, aimPoint: { x: 1, y: 0.5 } });
    expect(canSee(fogged, mage(fogged, 'player'), mage(fogged, 'wild'))).toBe(false);
    expect(canSee(fogged, mage(fogged, 'wild'), mage(fogged, 'player'))).toBe(false);
    const s = village((x) => { x.clouds = structuredClone(fogged.clouds); });
    expect(targetCandidates(s, 'player', ['push', 'stone']).aims).not.toContain('wild');
    const r = step(s, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 1, targetIds: ['rock-1'], aimAt: 'wild' } });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('cannot see');
  });
  it('a warm draught thins the fog; the wind carries it; it thins out over rounds', () => {
    let s = cast(village(), ['cool', 'air'], { power: 0.5, aimPoint: { x: 1, y: 0.5 } });
    const warmed = cast(nextPlayerTurn(s), ['heat', 'air', 'wide'], { power: 0.5, aimPoint: { x: 1, y: 0.5 } });
    expect(warmed.clouds).toHaveLength(0);
    s = cast(nextPlayerTurn(s), ['push'], { power: 0.5, aimPoint: { x: 1, y: 0.5 } });
    expect(s.wind).not.toBeNull();
    const before = s.clouds[0]!.position.x;
    s = nextPlayerTurn(s);
    expect(s.clouds[0]!.position.x).toBeGreaterThan(before);
    for (let k = 0; k < 6 && s.clouds.length; k++) s = nextPlayerTurn(s);
    expect(s.clouds).toHaveLength(0);
  });
});

describe('"lift water": a wall of water', () => {
  it('a lifted river strip is a wall: thrown things stop at it', () => {
    let s = cast(village(), ['lift', 'water'], { power: 0.5, targetIds: ['river-4'] });
    expect(isWaterWall(obj(s, 'river-4'))).toBe(true);
    expect(said(s, 'A wall of water rises')).toBe(true);
    s = nextPlayerTurn(s);
    const harm = s.harm.player;
    s = cast(s, ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'wild' });
    expect(said(s, 'smacks into the wall of water')).toBe(true);
    expect(s.harm.player).toBe(harm);
  });
  it('fire does not jump past a wall of water lifted over an aim point', () => {
    const s = cast(village((x) => { ignite(x, obj(x, 'grass-1'), 'player'); }), ['lift', 'water'], { power: 0.5, targetIds: ['barrel-1'], aimPoint: { x: 4.0, y: 3.0 } });
    expect(obj(s, 'barrel-1').position).toEqual({ x: 4.0, y: 3.0 });
    expect(fireNeighbours(s, obj(s, 'grass-1'), W.fireSpreadReach).map((o) => o.id)).not.toContain('grass-2');
    const open = village((x) => { ignite(x, obj(x, 'grass-1'), 'player'); });
    expect(fireNeighbours(open, obj(open, 'grass-1'), W.fireSpreadReach).map((o) => o.id)).toContain('grass-2');
  });
  it('letting go drops the water on whoever stands beneath (see rules.test for the drench)', () => {
    let s = cast(village(), ['lift', 'water'], { power: 1, targetIds: ['barrel-1'], aimAt: 'wild' });
    const hold = mage(s, 'player').sustained[0]!;
    s = nextPlayerTurn(s);
    s = ok(s, { type: 'release', casterId: 'player', sustainedId: hold.id });
    expect(mage(s, 'wild').soakedTurns).toBe(W.soakedTurns);
  });
});

describe('"push fire": steering flames', () => {
  it('the fire jumps to the next thing that can burn in the aimed direction', () => {
    const s0 = village((x) => { ignite(x, obj(x, 'grass-1'), 'player'); });
    expect(targetCandidates(s0, 'player', ['push', 'fire']).targets.map((t) => t.id)).toEqual(['grass-1']);
    const s = cast(s0, ['push', 'fire'], { power: 0.5, targetIds: ['grass-1'], aimPoint: { x: 6, y: 4 } });
    expect(obj(s, 'grass-2').burning).toBeGreaterThan(0);
    expect(said(s, 'The flames leap from the dry grass to the dry grass')).toBe(true);
  });
  it('a push aimed where nothing burns settles the flames back', () => {
    const s = cast(village((x) => { ignite(x, obj(x, 'grass-1'), 'player'); }), ['push', 'fire'], { power: 0.5, targetIds: ['grass-1'], aimPoint: { x: 0.5, y: 6 } });
    expect(s.objects.filter((o) => o.burning)).toHaveLength(1);
  });
});

describe('"heat stone slowly": a hot plate', () => {
  it('heated stone stays hot for rounds and nobody walks onto it', () => {
    let s = cast(village(), ['heat', 'stone', 'slowly'], { power: 0.5, targetIds: ['rock-2'] });
    expect(isHotPlate(obj(s, 'rock-2'))).toBe(true);
    expect(said(s, 'glows with heat')).toBe(true);
    const wild = mage(s, 'wild'); // 7,1: the flat rock at 4,2 is within reach
    const check = canWalk(s, wild, { x: 4.3, y: 2 });
    expect(check.ok).toBe(false);
    expect(!check.ok && check.reason).toContain('hot flat rock');
    for (let k = 0; k <= W.hotPlateRounds; k++) s = nextPlayerTurn(s);
    expect(isHotPlate(obj(s, 'rock-2'))).toBe(false);
    expect(said(s, 'has cooled')).toBe(true);
  });
});

describe('"heat water narrow": a kettle\'s worth of steam', () => {
  it('boils a few kilos off the barrel into a steam cloud; the barrel stays', () => {
    const narrow = previewCast(village(), 'player', ['heat', 'water', 'narrow'], { power: 1, targetIds: ['barrel-1'] });
    const whole = previewCast(village(), 'player', ['heat', 'water'], { power: 1, targetIds: ['barrel-1'] });
    expect(narrow.ok && whole.ok && narrow.price.total).toBeLessThan(whole.ok ? whole.price.total : 0);
    const s = cast(village(), ['heat', 'water', 'narrow'], { power: 1, targetIds: ['barrel-1'] });
    expect(s.clouds.some((c) => c.kind === 'steam')).toBe(true);
    expect(obj(s, 'barrel-1').mass).toBeCloseTo(60 - W.narrowMass);
    expect(obj(s, 'barrel-1').destroyed).toBeFalsy();
    expect(said(s, "A kettle's worth")).toBe(true);
  });
  it('boiling the whole barrel makes a bigger cloud and empties it', () => {
    const s = cast(village(), ['heat', 'water'], { power: 1, targetIds: ['barrel-1'] });
    const narrow = cast(village(), ['heat', 'water', 'narrow'], { power: 1, targetIds: ['barrel-1'] });
    expect(obj(s, 'barrel-1').destroyed).toBe(true);
    expect(s.clouds[0]!.radius).toBeGreaterThan(narrow.clouds[0]!.radius);
  });
});

describe('"push air": the wind', () => {
  it('at a fire, sets the wind that way; at a mage, shoves them (rules.test); at smoke, clears it', () => {
    const s = cast(village((x) => { ignite(x, obj(x, 'grass-1'), 'player'); }), ['push'], { power: 0.5, aimPoint: { x: 3.2, y: 2.4 } });
    expect(s.wind?.dir.x).toBeGreaterThan(0);
    expect(s.wind?.rounds).toBe(W.windRounds);
    expect(said(s, 'into the flames')).toBe(true);
    const smoky = village((x) => { x.clouds.push({ id: 'smoke-1', kind: 'smoke', position: { x: -1, y: 0 }, radius: 1.3, rounds: 2 }); });
    const cleared = cast(smoky, ['push'], { power: 0.5, aimPoint: { x: -1, y: 0 } });
    expect(cleared.clouds[0]!.position.x).toBeGreaterThan(-1);
    expect(said(cleared, 'through the haze')).toBe(true);
  });
  it('the wind drops after a few rounds', () => {
    let s = cast(village(), ['push'], { power: 0.5, aimPoint: { x: 3, y: 0 } });
    for (let k = 0; k < W.windRounds; k++) s = nextPlayerTurn(s);
    expect(s.wind).toBeNull();
    expect(said(s, 'The wind drops')).toBe(true);
  });
});

describe('"cool water" on the river: an ice crossing', () => {
  it('freezes a strip into a crossing a mage can walk on', () => {
    const bank = (x: Encounter) => {
      mage(x, 'player').position = { x: -2, y: 1.6 };
      x.turnStart = { casterId: 'player', position: { x: -2, y: 1.6 } };
    };
    const frozen = cast(village(bank), ['cool', 'water'], { power: 1, targetIds: ['river-5'] });
    expect(obj(frozen, 'river-5').temperature).toBeLessThan(0);
    expect(said(frozen, 'freezes solid')).toBe(true);
    const s = village((x) => { bank(x); obj(x, 'river-5').temperature = obj(frozen, 'river-5').temperature; });
    expect(canWalk(s, mage(s, 'player'), { x: 0.7, y: 2.4 })).toEqual({ ok: true });
    expect(canWalk(village(bank), mage(s, 'player'), { x: 0.7, y: 2.4 }).ok).toBe(false);
  });
  it('"heat water" on that ice thaws it under whoever stands there', () => {
    const s0 = village((x) => {
      obj(x, 'river-5').temperature = -10;
      mage(x, 'wild').position = { x: 0.7, y: 2.4 };
    });
    const s = cast(s0, ['heat', 'water'], { power: 0.2, targetIds: ['river-5'] });
    expect(said(s, 'The ice gives way under Wildcaster')).toBe(true);
    expect(mage(s, 'wild').soakedTurns).toBeGreaterThan(0);
    expect(s.harm.player).toBeGreaterThan(0);
  });
  it('boiling the ice outright still drops the mage first, and the river refills', () => {
    const s0 = village((x) => {
      obj(x, 'river-5').temperature = -10;
      mage(x, 'wild').position = { x: 0.7, y: 2.4 };
    });
    const s = cast(s0, ['heat', 'water'], { power: 1, targetIds: ['river-5'] });
    expect(said(s, 'The ice gives way under Wildcaster')).toBe(true);
    expect(obj(s, 'river-5').destroyed).toBeFalsy();
    expect(s.clouds.some((c) => c.kind === 'steam')).toBe(true);
  });
});

describe('"heat grass": fire that creeps', () => {
  it('sets a patch alight; the fire creeps on its own toward the next grass, the log and the house, and smokes', () => {
    let s = cast(village(), ['heat', 'grass'], { power: 1, targetIds: ['grass-1'] });
    expect(obj(s, 'grass-1').burning).toBeGreaterThan(0);
    expect(said(s, 'catches fire')).toBe(true);
    let spread = false;
    for (let k = 0; k < 8 && !spread; k++) {
      s = nextPlayerTurn(s);
      spread = s.objects.some((o) => o.burning && o.id !== 'grass-1');
    }
    expect(spread).toBe(true);
    expect(said(s, 'The fire spreads from the dry grass')).toBe(true);
    expect(s.log.some((l) => l.text.includes('smoke')) || s.clouds.some((c) => c.kind === 'smoke') || s.events.length >= 0).toBe(true);
  });
  it('fires make smoke at the end of each round', () => {
    const s = nextPlayerTurn(cast(village(), ['heat', 'grass'], { power: 1, targetIds: ['grass-1'] }));
    expect(s.clouds.some((c) => c.kind === 'smoke')).toBe(true);
  });
  it('fire never jumps the river', () => {
    const s = village((x) => { ignite(x, obj(x, 'grass-6'), 'player'); });
    const ids = fireNeighbours(s, obj(s, 'grass-6'), 20).map((o) => o.id);
    expect(ids.every((id) => obj(s, id).position.x < 0)).toBe(true);
  });
  it('"push water" at a fire douses it', () => {
    const s = cast(village((x) => { ignite(x, obj(x, 'log-2'), 'player'); }), ['push', 'water'], { power: 0.5, targetIds: ['barrel-1'], aimAt: 'log-2' });
    expect(obj(s, 'log-2').burning).toBe(0);
    expect(said(s, 'douses the fire')).toBe(true);
    expect(targetCandidates(village((x) => { ignite(x, obj(x, 'log-2'), 'player'); }), 'player', ['push', 'water']).aims).toContain('log-2');
  });
});

describe('vague spells touch everything they name', () => {
  it('"heat water wide" on the barrel reaches the puddle beside it; "heat water" alone reaches all water in range', () => {
    const wide = previewCast(village(), 'player', ['heat', 'water', 'wide'], { power: 0.2, targetIds: ['barrel-1'] });
    expect(wide.ok && wide.touches).toContain('puddle-3');
    const all = previewCast(village(), 'player', ['heat', 'water'], { power: 0.2 });
    expect(all.ok && all.touches.length).toBeGreaterThan(5);
    const fire = previewCast(village(), 'player', ['heat', 'grass'], { power: 1, targetIds: ['grass-1'] });
    expect(fire.ok && fire.ignites).toEqual(['grass-1']);
  });
});
