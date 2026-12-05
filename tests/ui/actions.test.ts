import { describe, expect, it } from 'vitest';
import { act, createFight, createMission, knockoutForce, opening, previewAction } from '../../src/engine';
import { menuFor, pulseTargets, SPELL_VERB, theirTurnText, tipFor, turnLabel, turnText, walkCover } from '../../src/ui/actions';
import type { Lesson } from '../../src/engine/types';
import { WORDS } from '../../src/data/words';
import { NIGHT_ROUTES } from '../../src/data/routes';
import { afterFirstKill, place, play, setActor } from '../engine/helpers';

describe('what a click offers', () => {
  it('at the start only the branch has something to do, and it pulses', () => {
    const s = createFight();
    expect(pulseTargets(s)).toEqual(['branch']);
    expect(menuFor(s, 'branch')!.items.map((i) => i.id)).toEqual(['pickUp']);
    // Before the branch, a soldier offers a strike that can't be made.
    const m = menuFor(s, 'rearguard')!;
    expect(m.items.find((i) => i.id === 'strike')!.enabled).toBe(false);
  });

  it('once armed, the rear guard pulses and offers a strike', () => {
    const s = act(createFight(), { kind: 'pickUp' }).state;
    expect(pulseTargets(s)).toEqual(['rearguard']);
    const strike = menuFor(s, 'rearguard')!.items.find((i) => i.id === 'strike')!;
    expect(strike.enabled).toBe(true);
    expect(strike.line).toMatch(/rear guard/);
  });

  it('after the gem speaks, Abel pulses and offers to turn the ward off, keeping the branch', () => {
    const s = afterFirstKill();
    expect(pulseTargets(s)).toEqual(['abel']);
    const menu = menuFor(s, 'abel')!;
    const items = menu.items.map((i) => i.id);
    expect(items).toEqual(['release', 'wait']);
    const turnOff = menu.items[0]!;
    expect(turnOff.verb).toBe(`Turn off the ward · ${WORDS.release.word}`);
    expect(turnOff.line).toMatch(/keep the branch/);
    expect(turnOff.line).not.toMatch(/let .* go|drop/i);
    // The held branch leads to the same menu.
    expect(menuFor(s, 'branch')!.items.map((i) => i.id)).toEqual(items);
  });

  it('push shows up on soldiers only once taught', () => {
    let s = afterFirstKill();
    expect(menuFor(s, 'sergeant')!.items.map((i) => i.id)).toEqual(['strike']);
    s = { ...s, unlocked: ['release', 'push'] };
    const push = menuFor(s, 'sergeant')!.items.find((i) => i.id === 'push')!;
    expect(push.action).toEqual({ kind: 'castSetup', spell: 'push', target: 'sergeant' });
    expect(push.verb).toBe(`Push · ${WORDS.push.word}`);
    expect(push.isNew).toBe(true);
    expect(push.line).toMatch(/hard enough, it knocks him out/i);
  });

  it('the dead, the man who ran, the family and the end of the fight offer nothing', () => {
    const s = afterFirstKill();
    expect(menuFor(s, 'rearguard')).toBeNull();
    expect(menuFor(s, 'spearman')).toBeNull();
    expect(menuFor({ ...s, unlocked: ['release', 'push'] }, 'spearman')).toBeNull();
    expect(menuFor(s, 'mother')).toBeNull();
    expect(menuFor({ ...s, beat: 'won' }, 'sergeant')).toBeNull();
  });

  it('tips name things and their state', () => {
    const s = afterFirstKill();
    expect(tipFor(s, 'rearguard')).toMatch(/dead/);
    // The young soldier has run off the tile: nothing to point at.
    expect(tipFor(s, 'spearman')).toBeNull();
    expect(tipFor(s, 'father')).toMatch(/Father/);
    expect(tipFor(setActor(s, 'sergeant', { state: 'dazed' }), 'sergeant')).toMatch(/dazed/);
  });

  it('the turn banner appears once the fight begins', () => {
    expect(turnText(createFight())).toBeNull();
    expect(turnText(afterFirstKill())).toBe('Turn 1 · your move');
  });
});

describe('preview lines', () => {
  it('say where a push lands and what it costs, without changing anything', () => {
    let s = { ...afterFirstKill(), unlocked: ['release', 'push'] as Lesson[] };
    s = place(s, 'abel', { x: 4, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: 1.5 } });
    const before = JSON.stringify(s);
    const p = previewAction(s, { kind: 'push', target: 'sergeant', force: 0.6 });
    expect(p.line).toMatch(/into the river/);
    expect(p.share).toBeGreaterThan(0.05);
    expect(p.shove?.outcome).toBe('river');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('a gentle push says he keeps his feet; a strike out of reach says so', () => {
    let s = { ...afterFirstKill(), unlocked: ['release', 'push'] as Lesson[] };
    s = place(s, 'abel', { x: -6, y: -4 });
    s = setActor(s, 'sergeant', { pos: { x: -4, y: -4 } });
    expect(previewAction(s, { kind: 'push', target: 'sergeant', force: 0 }).line).toMatch(/keeps his feet/);
    const far = setActor(s, 'sergeant', { pos: { x: 4, y: -4 } });
    expect(previewAction(far, { kind: 'strike', target: 'sergeant' }).line).toMatch(/out of reach/);
  });

  it('a hard push says he is out cold; a softer one warns that he will get up', () => {
    let s = { ...afterFirstKill(), unlocked: ['release', 'push'] as Lesson[] };
    s = place(s, 'abel', { x: -6, y: -4 });
    s = setActor(s, 'sergeant', { pos: { x: -4, y: -4 } });
    expect(previewAction(s, { kind: 'push', target: 'sergeant', force: knockoutForce() }).line).toMatch(/out cold/);
    const soft = previewAction(s, { kind: 'push', target: 'sergeant', force: knockoutForce() - 0.05 }).line;
    expect(soft).toMatch(/flat/);
    expect(soft).toMatch(/get up/);
  });
});

describe('the night camp', () => {
  const awake = () => opening(createMission('night')).state;

  it('asleep, nothing is offered and no turn shows', () => {
    const s = createMission('night');
    expect(turnText(s)).toBeNull();
    expect(pulseTargets(s)).toEqual([]);
  });

  it('awake, Abel can only end the turn; the men and the family offer nothing', () => {
    const s = awake();
    expect(menuFor(s, 'abel')!.items.map((i) => i.id)).toEqual(['wait']);
    expect(menuFor(s, 'abel')!.items[0]!.line).toMatch(/Keep still/);
    for (const id of ['spearman', 'mage', 'father', 'mother', 'sister']) expect(menuFor(s, id), id).toBeNull();
    expect(pulseTargets(s)).toEqual([]);
  });

  it('every night turn counts from one', () => {
    const s = awake();
    expect(turnText(s)).toBe('Turn 1 · your move');
    expect(turnLabel(3, 'night')).toBe('Turn 3 · your move');
    expect(turnLabel(3)).toBe('Turn 2 · your move');
  });

  it('tips say who is who, and how well Abel is hidden', () => {
    const s = awake();
    expect(tipFor(s, 'mage')).toMatch(/mage/i);
    expect(tipFor(s, 'spearman')).toMatch(/lantern/);
    expect(tipFor(s, 'mother')).toBe('Mother: asleep');
    expect(tipFor(s, 'abel')).toBe('Abel · Out of the light');
    const later = act(act(s, { kind: 'wait' }).state, { kind: 'wait' }).state;
    expect(tipFor(later, 'abel')).toBe('Abel · The light will reach you when they move');
  });

  it('a walk is marked by the cover where it ends', () => {
    const s = act(act(awake(), { kind: 'wait' }).state, { kind: 'wait' }).state;
    expect(walkCover(s, { x: 1.2, y: -4.0 })).toEqual({ tip: 'Hidden behind the old oak', bad: false, warn: false });
    expect(walkCover(s, { x: 1.2, y: -0.4 })).toEqual({ tip: 'In the lantern light: he will see you', bad: true, warn: false });
    expect(walkCover(s, { x: 4.0, y: -1.3 })).toEqual({ tip: 'The light will reach you when they move', bad: false, warn: true });
    // The riverbank has no lantern to hide from.
    expect(walkCover(createFight(), { x: 0, y: 0 })).toBeNull();
  });

  it('every spell in a menu carries its word', () => {
    for (const id of ['push', 'sleep', 'release'] as const) expect(SPELL_VERB[id]).toContain(WORDS[id].word);
  });

  it('once seen, nothing more is offered', () => {
    let s = awake();
    for (let k = 0; k < 3; k++) s = act(s, { kind: 'wait' }).state;
    expect(s.beat).toBe('caught');
    expect(menuFor(s, 'abel')).toBeNull();
    expect(turnText(s)).toBeNull();
  });
});

describe('the night camp: the gem holds the mage', () => {
  /** Abel hidden behind the old oak as the gem seizes the mage. */
  const holding = () => play(opening(createMission('night')).state, NIGHT_ROUTES.hidden).state;

  it('Abel can lend the gem strength or end the turn; once lent, not again this turn', () => {
    const s = holding();
    expect(s.beat).toBe('holding');
    const menu = menuFor(s, 'abel')!;
    expect(menu.items.map((i) => i.id)).toEqual(['lend', 'wait']);
    const lend = menu.items[0]!;
    expect(lend.enabled).toBe(true);
    expect(lend.isNew).toBe(true);
    expect(lend.cost).toBeGreaterThan(0);
    expect(menu.items[1]!.line).toMatch(/Keep still while the gem holds him/);
    const after = act(s, { kind: 'lend' }).state;
    const again = menuFor(after, 'abel')!.items[0]!;
    expect(again.enabled).toBe(false);
    expect(again.isNew).toBe(false);
    expect(again.line).toMatch(/this turn/);
  });

  it('the young soldier offers the sleep spell with its word; the mage and the family offer nothing', () => {
    const s = holding();
    const menu = menuFor(s, 'spearman')!;
    expect(menu.items.map((i) => i.id)).toEqual(['sleep']);
    const sleep = menu.items[0]!;
    expect(sleep.verb).toBe(`Sleep · ${WORDS.sleep.word}`);
    expect(sleep.action).toEqual({ kind: 'castSetup', spell: 'sleep', target: 'spearman' });
    expect(sleep.enabled).toBe(true);
    for (const id of ['mage', 'father', 'mother', 'sister']) expect(menuFor(s, id), id).toBeNull();
  });

  it('the young soldier pulses until asleep; Abel pulses once the hold is about to slip', () => {
    let s = holding();
    expect(pulseTargets(s)).toEqual(['spearman']);
    s = act(s, { kind: 'wait' }).state;
    s = act(s, { kind: 'wait' }).state;
    expect(s.hold).toBe(1);
    expect(pulseTargets(s)).toEqual(['spearman', 'abel']);
    expect(pulseTargets(act(s, { kind: 'lend' }).state)).toEqual(['spearman']);
  });

  it('tips say how long the mage is held, and how deeply the young soldier sleeps', () => {
    const s = holding();
    expect(tipFor(s, 'mage')).toBe('The mage: held by the gem, 3 turns left');
    expect(tipFor(s, 'spearman')).toBe('The young soldier, with the lantern');
    expect(tipFor(s, 'abel')).toMatch(/^Abel · Hidden behind the old oak/);
    const deep = act(s, { kind: 'sleep', target: 'spearman', force: 1 }).state;
    expect(tipFor(deep, 'spearman')).toBe('The young soldier: asleep till morning');
    const doze = act(s, { kind: 'sleep', target: 'spearman', force: 0 }).state;
    expect(tipFor(doze, 'spearman')).toMatch(/^The young soldier: dozing, wakes in \d+ turns?$/);
  });

  it('the banner counts down the hold; their turn reads as the gem holding on', () => {
    const s = holding();
    expect(turnText(s)).toBe(`Turn ${s.turn} · the gem holds him: 3 turns`);
    expect(turnLabel(7, 'night', 1)).toBe('Turn 7 · the gem holds him: 1 turn');
    expect(theirTurnText(s)).toBe('The gem holds on…');
    expect(theirTurnText(opening(createMission('night')).state)).toBe('They move…');
  });

  it('when the hold breaks, or the young soldier sleeps, nothing more is offered', () => {
    let s = holding();
    for (let k = 0; k < 3; k++) s = act(s, { kind: 'wait' }).state;
    expect(s.beat).toBe('broke');
    expect(menuFor(s, 'abel')).toBeNull();
    expect(pulseTargets(s)).toEqual([]);
    const slept = act(holding(), { kind: 'sleep', target: 'spearman', force: 1 }).state;
    expect(slept.beat).toBe('slept');
    expect(menuFor(slept, 'abel')).toBeNull();
    expect(turnText(slept)).toBeNull();
  });
});
