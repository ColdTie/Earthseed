import { describe, expect, it } from 'vitest';
import { createFight, knockoutForce, knocksOut, pushSpeed, slideDistance, tracePush, traceShove } from '../../src/engine';
import { TUNING } from '../../src/data/tuning';
import { place, setActor } from './helpers';

describe('shoves', () => {
  it('more force means more speed and a longer slide', () => {
    expect(pushSpeed(0)).toBe(TUNING.push.minSpeed);
    expect(pushSpeed(1)).toBe(TUNING.push.maxSpeed);
    expect(pushSpeed(2)).toBe(TUNING.push.maxSpeed);
    expect(slideDistance(pushSpeed(1))).toBeGreaterThan(slideDistance(pushSpeed(0.5)));
  });

  it('a short shove on open ground only moves him; a long one knocks him flat', () => {
    let s = createFight();
    s = place(s, 'sergeant', { x: 0, y: -2 });
    expect(traceShove(s, 'sergeant', { x: 0, y: -2 }, { x: -1, y: 0 }, 1).outcome).toBe('moved');
    expect(traceShove(s, 'sergeant', { x: 0, y: -2 }, { x: -1, y: 0 }, 2.5).outcome).toBe('knockedDown');
  });

  it('a shove across the bank drops him in the river', () => {
    const s = createFight();
    const tr = traceShove(s, 'sergeant', { x: 4, y: 2 }, { x: 0, y: 1 }, 4);
    expect(tr.outcome).toBe('river');
    expect(tr.to.y).toBeGreaterThan(s.arena.riverBankY!);
  });

  it('a tree in the way stops him dead', () => {
    const s = createFight();
    const oak = s.arena.trees.find((t) => t.id === 'oak')!;
    const tr = traceShove(s, 'sergeant', { x: oak.pos.x, y: oak.pos.y - 2 }, { x: 0, y: 1 }, 5);
    expect(tr.outcome).toBe('tree');
    expect(tr.other).toBe('oak');
    expect(tr.to.y).toBeLessThan(oak.pos.y);
  });

  it('another soldier in the way is a collision', () => {
    let s = createFight();
    s = place(s, 'spearman', { x: 0, y: -3 });
    const tr = traceShove(s, 'sergeant', { x: -3, y: -3 }, { x: 1, y: 0 }, 5);
    expect(tr.outcome).toBe('collide');
    expect(tr.other).toBe('spearman');
  });

  it('a shove past the tile edge sends him over the bank', () => {
    const s = createFight();
    const tr = traceShove(s, 'sergeant', { x: 0, y: -5 }, { x: 0, y: -1 }, 3);
    expect(tr.outcome).toBe('edge');
  });

  it('the slider mark sits exactly where a blast starts to knock a man out', () => {
    const at = knockoutForce();
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(1);
    expect(pushSpeed(at)).toBeCloseTo(TUNING.push.knockoutSpeed);
    expect(knocksOut(at)).toBe(true);
    expect(knocksOut(at - 0.01)).toBe(false);
    expect(knocksOut(1)).toBe(true);
    expect(knocksOut(0)).toBe(false);
  });

  it('a full-force blast is a knockout on land, but the river and the bank take a man either way', () => {
    let s = createFight();
    s = place(s, 'abel', { x: -6, y: -4 });
    s = setActor(s, 'sergeant', { pos: { x: -4, y: -4 } });
    expect(tracePush(s, 'sergeant', 1).knockout).toBe(true);
    expect(tracePush(s, 'sergeant', 0).knockout).toBe(false);
    // Toward the river.
    s = place(s, 'abel', { x: 4, y: -2 });
    s = setActor(s, 'sergeant', { pos: { x: 4, y: 1.5 } });
    const river = tracePush(s, 'sergeant', 1);
    expect(river.outcome).toBe('river');
    expect(river.knockout).toBe(false);
  });

  it('a body flung toward the family comes down short of them: they are never a weapon', () => {
    let s = createFight();
    const mira = s.actors.find((a) => a.id === 'sister')!;
    // The sergeant two metres west of Mira, blasted east straight at her.
    s = setActor(s, 'sergeant', { pos: { x: mira.pos.x - 2, y: mira.pos.y } });
    const tr = traceShove(s, 'sergeant', { x: mira.pos.x - 2, y: mira.pos.y }, { x: 1, y: 0 }, 5);
    expect(tr.outcome).not.toBe('collide');
    expect(tr.other).toBeUndefined();
    expect(Math.hypot(tr.to.x - mira.pos.x, tr.to.y - mira.pos.y)).toBeGreaterThanOrEqual(2 * TUNING.move.personRadius - 1e-6);
  });
});
