import { describe, expect, it } from 'vitest';
import { previewCast, targetCandidates } from '../../src/engine';
import { createEncounter } from '../../src/engine';
import { duel, find, turnOf } from './helpers';

const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();

describe('targetCandidates', () => {
  const s = turnOf(duel(), 'p');
  it('after push: stones and water are targets, enemies are aims, and an aim is needed', () => {
    const c = targetCandidates(s, 'p', ['push']);
    expect(ids(c.targets)).toEqual(['boulder', 'cup', 'puddle', 'rock']);
    expect(c.targets.find((t) => t.id === 'rock')!.runeId).toBe('stone');
    expect(c.targets.find((t) => t.id === 'cup')!.runeId).toBe('water');
    expect(c.aims).toEqual(['e']);
    expect(c.needsAim).toBe(true);
  });
  it('after push stone: only stones, enemies still aims, no air push', () => {
    const c = targetCandidates(s, 'p', ['push', 'stone']);
    expect(ids(c.targets)).toEqual(['boulder', 'rock']);
    expect(c.aims).toEqual(['e']);
    expect(c.needsAim).toBe(false);
  });
  it('after lift stone: a mage or a spot to hold it over, but no aim needed', () => {
    const c = targetCandidates(s, 'p', ['lift', 'stone']);
    expect(c.aims).toEqual(['e']);
    expect(c.wantsSpot).toBe(true);
    expect(c.needsAim).toBe(false);
  });
  it('after cool air: a spot must be picked', () => {
    const c = targetCandidates(s, 'p', ['cool', 'air']);
    expect(c.targets).toEqual([]);
    expect(c.wantsSpot).toBe(true);
    expect(c.needsAim).toBe(true);
  });
  it('things hidden in a cloud are not candidates', () => {
    const t = structuredClone(s);
    t.clouds.push({ id: 'fog', kind: 'fog', position: { x: -3, y: 0 }, radius: 0.6, rounds: 2 });
    expect(ids(targetCandidates(t, 'p', ['push', 'stone']).targets)).toEqual(['boulder']);
  });
  it('after block, or nothing: no candidates', () => {
    expect(targetCandidates(s, 'p', ['block'])).toEqual({ targets: [], aims: [], needsAim: false, wantsSpot: false });
    expect(targetCandidates(s, 'p', [])).toEqual({ targets: [], aims: [], needsAim: false, wantsSpot: false });
    expect(targetCandidates(s, 'nobody', ['push']).targets).toEqual([]);
  });
  it('leaves out things out of range and knocked-out mages', () => {
    const t = structuredClone(s);
    t.objects.push({ id: 'far', kind: 'stone', material: 'stone', mass: 5, temperature: 10, position: { x: 100, y: 0 }, height: 0, speed: 0, heldBy: null });
    find(t, 'e').knockedOut = 'offTile';
    const c = targetCandidates(t, 'p', ['push']);
    expect(ids(c.targets)).not.toContain('far');
    expect(c.aims).toEqual([]);
  });
});

describe('previewCast: what the ghost shows', () => {
  it('an air push reports the slide, and a knockout when it crosses the edge', () => {
    const s = turnOf(duel(), 'p');
    const near = previewCast(s, 'p', ['push'], { power: 0.3, aimAt: 'e' });
    expect(near.ok && near.moves.map((m) => m.id)).toEqual(['e']);
    expect(near.ok && near.moves[0]!.to.x).toBeGreaterThan(near.ok ? near.moves[0]!.from.x : 0);
    expect(near.ok && near.knockouts).toEqual([]);
    const edge = structuredClone(s);
    find(edge, 'e').position = { x: 11.5, y: 0 };
    const off = previewCast(edge, 'p', ['push'], { power: 1, aimAt: 'e' });
    expect(off.ok && off.knockouts).toEqual([{ id: 'e', reason: 'offTile' }]);
  });
  it('a throw moves the object to the victim, landing at their feet', () => {
    const s = turnOf(duel(), 'p');
    const pv = previewCast(s, 'p', ['push', 'stone'], { power: 0.5, targetIds: ['rock'], aimAt: 'e' });
    const move = pv.ok ? pv.moves.find((m) => m.id === 'rock') : undefined;
    const e = find(s, 'e').position;
    expect(Math.hypot(move!.to.x - e.x, move!.to.y - e.y)).toBeLessThan(1);
    expect(move!.to).not.toEqual(e);
  });
  it('an unaimed throw is a fling', () => {
    const s = turnOf(duel(), 'p');
    const pv = previewCast(s, 'p', ['push', 'stone'], { power: 0.5, targetIds: ['rock'] });
    expect(pv.ok && pv.flings).toEqual([{ id: 'rock', speed: 21 }]);
    expect(pv.ok && pv.moves).toEqual([]);
  });
  it('a lift reports its hold height', () => {
    const s = turnOf(duel(), 'p');
    const pv = previewCast(s, 'p', ['lift', 'stone'], { power: 0, targetIds: ['boulder'] });
    expect(pv.ok && pv.lifts).toEqual([{ id: 'boulder', height: 0.5 }]);
  });
  it('reports the caster collapsing too', () => {
    const s = structuredClone(turnOf(duel(), 'p'));
    find(s, 'p').energy = 100;
    const pv = previewCast(s, 'p', ['lift', 'stone'], { power: 1, targetIds: ['boulder'] });
    expect(pv.ok && pv.knockouts).toContainEqual({ id: 'p', reason: 'collapse' });
  });
  it('works on a fresh encounter with no prior moves', () => {
    const s = createEncounter({ seed: 1, tile: { width: 10, depth: 10 }, casters: [], objects: [] });
    expect(previewCast(s, 'x', ['push'], { power: 1 }).ok).toBe(false);
  });
});
