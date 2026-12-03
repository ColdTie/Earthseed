import { describe, expect, it } from 'vitest';
import { RUNE_REGISTRY } from '../../src/data/runes';
import { BURNING_VILLAGE } from '../../src/data/scenarios/burningVillage';
import { createEncounter, currentActor, ignite, previewCast, step, targetCandidates, type Action, type Encounter } from '../../src/engine';
import { castSteps } from '../../src/ui/castSteps';
import { describeOutcome, placeName } from '../../src/ui/outcome';
import { NO_TARGETING, type Targeting } from '../../src/ui/targeting';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The burning village on the player's turn, with no grass, fire or clouds. */
function bare(): Encounter {
  let s = ok(createEncounter(BURNING_VILLAGE), { type: 'beginCombat' });
  for (let k = 0; k < 4 && currentActor(s)!.id !== 'player'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s.objects = s.objects.filter((o) => o.kind !== 'grass');
  for (const o of s.objects) delete o.burning;
  s.clouds = [];
  return s;
}

const onBridge = { x: 0.3, y: 0 };

function steps(s: Encounter, runes: string[], targeting: Partial<Targeting> = {}, wardChosen = false) {
  return castSteps({
    runes,
    registry: RUNE_REGISTRY,
    targeting: { ...NO_TARGETING, ...targeting },
    cands: targetCandidates(s, 'player', runes),
    state: s,
    wardChosen,
    name: (id) => id,
  });
}

describe('cast steps', () => {
  it('with no runes, the next thing is a verb', () => {
    const r = steps(bare(), []);
    expect(r.current).toBe('verb');
    expect(r.prompt).toMatch(/Pick a verb/);
  });
  it('push: verb, then what, then where it goes', () => {
    const s = bare();
    let r = steps(s, ['push']);
    expect(r.current).toBe('what');
    expect(r.prompt).toMatch(/Click what to push/);
    r = steps(s, ['push', 'water'], { targetIds: ['river-4'] });
    expect(r.where).toBe('throw');
    expect(r.current).toBe('where');
    expect(r.prompt).toBe('Click where it goes: a mage, or any spot.');
    r = steps(s, ['push', 'water'], { targetIds: ['river-4'], at: onBridge });
    expect(r.current).toBe('ready');
    expect(r.steps.map((x) => x.key)).toEqual(['verb', 'what', 'where']);
    expect(r.steps.every((x) => x.done)).toBe(true);
  });
  it('a thrown thing can be aimed at a mage instead of a spot', () => {
    const r = steps(bare(), ['push', 'stone'], { targetIds: ['rock-1'], aimAt: 'wild' });
    expect(r.current).toBe('ready');
    expect(r.steps.find((x) => x.key === 'where')!.value).toBe('wild');
  });
  it('a push with a target rune but nothing clicked still asks what (no broad throw)', () => {
    const r = steps(bare(), ['push', 'stone']);
    expect(r.current).toBe('what');
  });
  it('heat with a target rune reads broadly: ready with every match', () => {
    const r = steps(bare(), ['heat', 'water']);
    expect(r.current).toBe('ready');
    expect(r.steps.find((x) => x.key === 'what')!.value).toMatch(/^every water in range/);
  });
  it('a lift may hang over a spot, but need not', () => {
    const r = steps(bare(), ['lift', 'stone'], { targetIds: ['rock-1'] });
    expect(r.where).toBe('hold');
    expect(r.current).toBe('ready');
    expect(r.steps.find((x) => x.key === 'where')!.optional).toBe(true);
  });
  it('the air is a spot', () => {
    const s = bare();
    expect(steps(s, ['cool', 'air']).current).toBe('where');
    expect(steps(s, ['cool', 'air'], { at: onBridge }).current).toBe('ready');
  });
  it('a ward needs its kind', () => {
    const s = bare();
    expect(steps(s, ['block']).current).toBe('ward');
    expect(steps(s, ['block'], {}, true).current).toBe('ready');
  });
});

describe('outcome lines', () => {
  it('names where the water lands, the fire it puts out, and who pays', () => {
    const s = bare();
    ignite(s, s.objects.find((o) => o.id === 'bridge')!, 'wild');
    const pv = previewCast(s, 'player', ['push', 'water'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    const lines = describeOutcome(pv, s, 'player').map((l) => l.text);
    expect(lines[0]).toMatch(/lands on the wooden bridge$/);
    expect(lines).toContain('Puts out the fire on the wooden bridge');
    expect(lines.at(-1)).toMatch(/^Costs you /);
  });
  it('with fuel, the fire pays and the caster pays nothing', () => {
    const s = bare();
    ignite(s, s.objects.find((o) => o.id === 'bridge')!, 'wild');
    const pv = previewCast(s, 'player', ['push', 'water', 'fuel'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    const lines = describeOutcome(pv, s, 'player');
    expect(lines.some((l) => /^The burning wooden bridge pays /.test(l.text) && l.tone === 'good')).toBe(true);
    expect(lines.at(-1)!.text).toBe('Costs you nothing');
  });
  it('a throw that falls short says so', () => {
    const s = bare();
    const pv = previewCast(s, 'player', ['push', 'stone'], { power: 0, targetIds: ['rock-1'], at: { x: 8, y: -1 } });
    const first = describeOutcome(pv, s, 'player')[0]!;
    expect(first.tone).toBe('bad');
    expect(first.text).toMatch(/falls short, .*more power to reach$/);
  });
  it('an error is one bad line; no preview is none', () => {
    const s = bare();
    const pv = previewCast(s, 'player', ['push', 'water', 'fuel'], { power: 0.5, targetIds: ['river-4'], at: onBridge });
    expect(describeOutcome(pv, s, 'player')).toEqual([{ text: 'No fire in reach to draw from.', tone: 'bad' }]);
    expect(describeOutcome(null, s, 'player')).toEqual([]);
  });
  it('a lift aimed at a mage says it hangs over them', () => {
    const s = bare();
    const pv = previewCast(s, 'player', ['lift', 'stone'], { power: 0.5, targetIds: ['boulder-1'], aimAt: 'wild' });
    expect(describeOutcome(pv, s, 'player')[0]).toEqual({ text: expect.stringMatching(/^The boulder rises [\d.]+ m and hangs over Wildcaster: release it/), tone: 'good' });
    const here = previewCast(s, 'player', ['lift', 'stone'], { power: 0.5, targetIds: ['boulder-1'] });
    expect(describeOutcome(here, s, 'player')[0]!.text).toMatch(/hangs where it lies$/);
  });
  it('places: the bridge, the river, the ground', () => {
    const s = bare();
    expect(placeName(s, onBridge)).toBe('on the wooden bridge');
    expect(placeName(s, s.objects.find((o) => o.id === 'river-4')!.position)).toBe('in the river');
    expect(placeName(s, { x: -6, y: 4 })).toBe('on the ground');
  });
});
