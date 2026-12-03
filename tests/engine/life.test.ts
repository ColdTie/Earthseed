/**
 * Drawing life (spec 6, Milestone 11): only the player can pay for a spell with the life
 * of a living thing beside them; each draw rolls hidden for the source's death; it all
 * goes on a hidden life debt; enemies who see it are confused.
 */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import { BURNING_VILLAGE } from '../../src/data/scenarios';
import { ENDINGS, debtTier, endingFor, forestNote } from '../../src/data/endings';
import {
  createEncounter, currentActor, deathChance, drawProblem, isAlive, lifeSources, previewCast, step, toVael,
  type Action, type Encounter,
} from '../../src/engine';

const L = TUNING.life;

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));

/** The village on the player's turn, with the player standing by a pine (pine-2 at −6.5, −7). */
function byThePine(seed = SAMPLE_ENCOUNTER.seed, mutate?: (s: Encounter) => void): Encounter {
  let s = ok(createEncounter({ ...SAMPLE_ENCOUNTER, seed }), { type: 'beginCombat' });
  while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s = structuredClone(s);
  mage(s, 'player').position = { x: -5.2, y: -6 };
  mutate?.(s);
  return s;
}
const PINE = 'pine-2';
const freeze = (targetIds: string[], drawFrom?: string): Action => ({ type: 'cast', casterId: 'player', runes: ['cool', 'water'], params: { power: 1, targetIds, ...(drawFrom ? { drawFrom } : {}) } });

describe('life sources', () => {
  it('pines and grass hold life; only the player knows how to draw it, and only from beside them', () => {
    const s = byThePine();
    const pine = obj(s, PINE);
    expect(pine.life?.max).toBe(Math.round(3.6 * L.pineLifePerMetre));
    expect(isAlive(pine)).toBe(true);
    expect(obj(s, 'grass-1').life?.max).toBe(L.grassLife);
    expect(lifeSources(s, mage(s, 'player')).map((o) => o.id)).toContain(PINE);
    expect(drawProblem(s, mage(s, 'player'), PINE)).toBeNull();
    expect(drawProblem(s, mage(s, 'wild'), PINE)).toMatch(/does not know/);
    expect(drawProblem(s, mage(s, 'player'), 'pine-1')).toMatch(/too far/);
    expect(drawProblem(s, mage(s, 'player'), 'boulder-1')).toMatch(/not alive/);
    expect(step(s, { type: 'cast', casterId: 'player', runes: ['cool', 'water'], params: { power: 0.2, targetIds: ['puddle-1'], drawFrom: 'pine-1' } }).ok).toBe(false);
  });

  it('living pines are never fuel and block walking', () => {
    const s = byThePine();
    expect(obj(s, PINE).fixed).toBe(true);
    expect(step(s, { type: 'move', casterId: 'player', to: obj(s, PINE).position }).ok).toBe(false);
  });
});

describe('paying with life', () => {
  it('the source pays, the body does not, and the debt grows by what was drawn', () => {
    const s0 = byThePine(11);
    const body = mage(s0, 'player').energy;
    const p = previewCast(s0, 'player', ['cool', 'water'], { power: 0.3, targetIds: ['puddle-1'], drawFrom: PINE });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.draw?.id).toBe(PINE);
    expect(p.draw?.amount).toBeCloseTo(p.price.total, 0);
    expect(p.draw?.deathChance).toBeGreaterThan(L.deathBase);
    expect(p.draw?.deathChance).toBeLessThan(0.2);
    const s = ok(s0, { type: 'cast', casterId: 'player', runes: ['cool', 'water'], params: { power: 0.3, targetIds: ['puddle-1'], drawFrom: PINE } });
    expect(mage(s, 'player').energy).toBeGreaterThanOrEqual(body);
    expect(obj(s, PINE).life!.energy).toBeCloseTo(obj(s0, PINE).life!.max - p.price.total, 0);
    expect(s.lifeDebt).toBeCloseTo(p.price.total + (obj(s, PINE).withered ? L.debtPerDeath : 0), 0);
    expect(said(s, `draws ${toVael(p.price.total).toFixed(1)}`) || said(s, 'draws')).toBe(true);
    expect(s.events.some((e) => e.type === 'draw' && e.id === PINE)).toBe(true);
  });

  it('a spell bigger than the source empties it and the body pays the rest', () => {
    const s0 = byThePine(5, (x) => { obj(x, PINE).life!.energy = 50_000; });
    const body = mage(s0, 'player').energy;
    const p = previewCast(s0, 'player', ['cool', 'water'], { power: 1, targetIds: ['river-1'], drawFrom: PINE });
    expect(p.ok && p.draw?.amount).toBe(50_000);
    const s = ok(s0, { type: 'cast', casterId: 'player', runes: ['cool', 'water'], params: { power: 1, targetIds: ['river-1'], drawFrom: PINE } });
    expect(obj(s, PINE).withered).toBe(true);
    expect(isAlive(obj(s, PINE))).toBe(false);
    expect(s.livesTaken).toBe(1);
    expect(body - mage(s, 'player').energy).toBeGreaterThan(0);
    expect(said(s, 'it withers')).toBe(true);
    expect(s.events.some((e) => e.type === 'wither')).toBe(true);
  });

  it('the death roll is hidden and bigger draws kill more often', () => {
    const pine = obj(byThePine(), PINE);
    expect(deathChance(pine, 0)).toBeCloseTo(L.deathBase);
    expect(deathChance(pine, pine.life!.max)).toBeCloseTo(Math.min(1, L.deathBase + L.deathScale));
    expect(deathChance(pine, pine.life!.max * 0.5)).toBeLessThan(deathChance(pine, pine.life!.max * 0.9));
    let small = 0;
    let big = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const cheap = ok(byThePine(seed), freeze(['puddle-1'], PINE));
      if (obj(cheap, PINE).withered) small += 1;
      // Freezing the whole river from one pine is nearly its whole life.
      const greedy = ok(byThePine(seed), freeze(['river-1', 'river-2', 'river-3', 'river-4'], PINE));
      if (obj(greedy, PINE).withered) big += 1;
    }
    expect(small).toBeLessThan(8);
    expect(big).toBeGreaterThan(small);
    expect(big).toBeGreaterThanOrEqual(15);
  });

  it('Quick Recovery only returns what the body paid', () => {
    const s0 = byThePine(3);
    const fromBody = ok(s0, freeze(['river-1']));
    const fromPine = ok(s0, freeze(['river-1'], PINE));
    expect(said(fromBody, 'Quick Recovery returns')).toBe(true);
    expect(said(fromPine, 'Quick Recovery returns')).toBe(false);
    expect(mage(fromPine, 'player').energy).toBeGreaterThan(mage(fromBody, 'player').energy);
  });

  it('enemies who see a draw are confused, each in their own words, and more so each time', () => {
    const s0 = byThePine(2, (x) => {
      mage(x, 'wild').position = { x: -3, y: -5 };
      mage(x, 'add').position = { x: 9, y: 7 };
    });
    const s = ok(s0, freeze(['puddle-1'], PINE));
    expect(said(s, 'Wildcaster stares at the withering green')).toBe(true);
    expect(s.drawsSeen.wild).toBe(1);
    expect(said(s, 'Hedge mage gapes')).toBe(true);
    expect(s.drawsSeen.add).toBe(1);
    // Second draw on a later turn: the next line.
    let t = s;
    while (t.phase === 'combat' && currentActor(t)!.id !== 'player') t = ok(t, { type: 'pass', casterId: currentActor(t)!.id });
    const t2 = ok(structuredClone(t), { type: 'cast', casterId: 'player', runes: ['cool', 'water'], params: { power: 0.3, targetIds: ['puddle-2'], drawFrom: PINE } });
    expect(t2.drawsSeen.wild).toBe(2);
    expect(said(t2, 'backs a step away')).toBe(true);
  });

  it('a fogged enemy sees nothing and says nothing', () => {
    const s0 = byThePine(2, (x) => {
      mage(x, 'wild').position = { x: -3, y: -5 };
      x.clouds.push({ id: 'fog-x', kind: 'fog', position: { x: -4.1, y: -5.5 }, radius: 1, rounds: 3 });
    });
    const s = ok(s0, freeze(['puddle-1'], PINE));
    expect(s.drawsSeen.wild).toBeUndefined();
  });
});

describe('the forest remembers (life debt carried in)', () => {
  it('withers nothing at zero debt, one source per witherPerDebt, never past the cap, by a seeded roll', () => {
    const base = BURNING_VILLAGE.setup;
    const clean = createEncounter(base);
    expect(clean.objects.filter((o) => o.withered).length).toBe(0);
    const sources = clean.objects.filter(isAlive).length;
    expect(sources).toBeGreaterThan(3);

    const one = createEncounter({ ...base, lifeDebt: TUNING.life.witherPerDebt });
    const withered = one.objects.filter((o) => o.withered);
    expect(withered.length).toBe(1);
    expect(isAlive(withered[0]!)).toBe(false);
    expect(one.objects.filter(isAlive).length).toBe(sources - 1);
    // Same seed, same debt: same tree.
    expect(createEncounter({ ...base, lifeDebt: TUNING.life.witherPerDebt }).objects.filter((o) => o.withered).map((o) => o.id)).toEqual(withered.map((o) => o.id));

    const ruin = createEncounter({ ...base, lifeDebt: TUNING.life.witherPerDebt * 1000 });
    const cap = Math.floor(sources * TUNING.life.witherMaxShare);
    expect(ruin.objects.filter((o) => o.withered).length).toBe(cap);
    expect(ruin.objects.filter(isAlive).length).toBe(sources - cap);
  });

  it('the ending and the picker note follow the debt tiers', () => {
    const t = TUNING.life.debtTiers;
    expect(debtTier(0)).toBe('clean');
    expect(debtTier(t.stained)).toBe('stained');
    expect(debtTier(t.hollow)).toBe('hollow');
    expect(forestNote(0)).toBe('');
    expect(forestNote(t.stained).length).toBeGreaterThan(0);
    expect(endingFor(t.hollow)).toBe(ENDINGS.hollow);
    expect(ENDINGS.clean).not.toEqual(ENDINGS.hollow);
  });
});
