import { beforeAll, describe, expect, it } from 'vitest';
import R from '@dimforge/rapier3d-compat';
import { VILLAGE } from '../../src/data/arenas/village';
import type { ArenaDef } from '../../src/data/arenas/types';
import { TUNING } from '../../src/data/tuning';
import { buildTerrain, heightAt } from '../../src/world/layout';
import { createPhysics, propCenterHeight, propIsDynamic } from '../../src/physics/world';

beforeAll(async () => {
  await R.init();
});

const settled = (arena: ArenaDef = VILLAGE, steps: number = TUNING.physics3d.settleSteps) => {
  const t = buildTerrain(arena);
  const ph = createPhysics(R, arena, t);
  ph.stepMany(steps);
  return { t, ph };
};

describe('arena physics', () => {
  it('creates a body for every movable prop, none for puddles', () => {
    const { ph } = settled(VILLAGE, 0);
    expect(ph.ids().sort()).toEqual(VILLAGE.props.filter(propIsDynamic).map((p) => p.id).sort());
  });
  it('rocks, logs and the barrel settle on the ground without falling through', () => {
    const { t, ph } = settled();
    for (const prop of VILLAGE.props.filter(propIsDynamic)) {
      const pose = ph.bodyPose(prop.id)!;
      const ground = heightAt(t, { x: pose.position.x, y: pose.position.z });
      expect(pose.position.y).toBeGreaterThan(ground);
      expect(pose.position.y - ground).toBeLessThan(propCenterHeight(prop) + 0.15);
      // Nothing wanders far from where the layout put it.
      expect(Math.hypot(pose.position.x - prop.position.x, pose.position.z - prop.position.y)).toBeLessThan(1);
    }
  });
  it('a log dropped on the bridge stays on the deck', () => {
    const arena = structuredClone(VILLAGE);
    const b = arena.bridge;
    arena.props.push({
      id: 'deck-log', name: 'deck log', kind: 'log', material: 'wood', mass: 50, temperature: 10,
      position: { ...b.center }, shape: 'log', size: 1.2, rotation: 0,
    });
    const { ph } = settled(arena);
    const pose = ph.bodyPose('deck-log')!;
    expect(pose.position.y).toBeGreaterThan(b.deckHeight);
    expect(pose.position.y).toBeLessThan(b.deckHeight + 0.4);
  });
  it('a nudge moves a rock', () => {
    const { ph } = settled();
    const before = ph.bodyPose('rock-1')!.position;
    expect(ph.nudge('rock-1', { x: 40, y: 10, z: 0 })).toBe(true);
    ph.stepMany(60);
    const after = ph.bodyPose('rock-1')!.position;
    expect(after.x - before.x).toBeGreaterThan(0.3);
    expect(ph.nudge('nope', { x: 1, y: 0, z: 0 })).toBe(false);
  });
  it('the same steps give exactly the same result', () => {
    const a = settled();
    const b = settled();
    for (const id of a.ph.ids()) expect(a.ph.bodyPose(id)).toEqual(b.ph.bodyPose(id));
  });
});

describe('animation hand-off', () => {
  it('an animated body goes where it is put, then falls when handed back', () => {
    const { ph } = settled();
    ph.setAnimated('rock-1', true);
    expect(ph.isAnimated('rock-1')).toBe(true);
    ph.setPose('rock-1', { x: -4, y: 3, z: -1 });
    ph.stepMany(2);
    expect(ph.bodyPose('rock-1')!.position.y).toBeCloseTo(3, 1);
    ph.stepMany(30);
    expect(ph.bodyPose('rock-1')!.position.y).toBeCloseTo(3, 1); // held while animated
    ph.setAnimated('rock-1', false);
    ph.stepMany(120);
    expect(ph.bodyPose('rock-1')!.position.y).toBeLessThan(1);
  });
  it('removing a body and the bridge', () => {
    const { ph } = settled();
    ph.remove('log-1');
    expect(ph.ids()).not.toContain('log-1');
    expect(ph.bodyPose('log-1')).toBeNull();
    expect(ph.hasBridge()).toBe(true);
    ph.removeBridge();
    expect(ph.hasBridge()).toBe(false);
  });
});
