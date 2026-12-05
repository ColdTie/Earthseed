import { describe, expect, it } from 'vitest';
import { act, createFight, createMission, knockoutForce, opening, previewAction } from '../../src/engine';
import { menuFor, pulseTargets, tipFor, turnLabel, turnText, walkCover } from '../../src/ui/actions';
import { afterFirstKill, place, setActor } from '../engine/helpers';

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
    expect(turnOff.verb).toBe('Turn off the ward');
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
    expect(push.action.kind).toBe('pushSetup');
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
    let s = { ...afterFirstKill(), unlocked: ['release', 'push'] as ('release' | 'push')[] };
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
    let s = { ...afterFirstKill(), unlocked: ['release', 'push'] as ('release' | 'push')[] };
    s = place(s, 'abel', { x: -6, y: -4 });
    s = setActor(s, 'sergeant', { pos: { x: -4, y: -4 } });
    expect(previewAction(s, { kind: 'push', target: 'sergeant', force: 0 }).line).toMatch(/keeps his feet/);
    const far = setActor(s, 'sergeant', { pos: { x: 4, y: -4 } });
    expect(previewAction(far, { kind: 'strike', target: 'sergeant' }).line).toMatch(/out of reach/);
  });

  it('a hard push says he is out cold; a softer one warns that he will get up', () => {
    let s = { ...afterFirstKill(), unlocked: ['release', 'push'] as ('release' | 'push')[] };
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

  it('once seen, nothing more is offered', () => {
    let s = awake();
    for (let k = 0; k < 3; k++) s = act(s, { kind: 'wait' }).state;
    expect(s.beat).toBe('caught');
    expect(menuFor(s, 'abel')).toBeNull();
    expect(turnText(s)).toBeNull();
  });
});
