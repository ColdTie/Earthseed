import { describe, expect, it } from 'vitest';
import { VILLAGE } from '../../src/data/arenas/village';
import type { ArenaDef } from '../../src/data/arenas/types';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import {
  arenaObjects, buildTerrain, heightAt, isInHouse, isInRiver, riverProfile, toTile, toWorld, validateArena,
} from '../../src/world/layout';

const clone = (): ArenaDef => structuredClone(VILLAGE);

describe('coordinates', () => {
  it('tile → world → tile round-trips; y becomes world z', () => {
    const p = { x: 3.5, y: -2.25 };
    const w = toWorld(p, 1.5);
    expect(w).toEqual({ x: 3.5, y: 1.5, z: -2.25 });
    expect(toTile(w)).toEqual(p);
  });
});

describe('village arena', () => {
  it('passes validation', () => {
    expect(validateArena(VILLAGE)).toEqual([]);
  });
  it('matches the engine tile size', () => {
    expect(VILLAGE.tile.width).toBe(SAMPLE_ENCOUNTER.tile.width);
    expect(VILLAGE.tile.depth).toBe(SAMPLE_ENCOUNTER.tile.depth);
  });
  it('feeds the sample encounter its objects', () => {
    expect(SAMPLE_ENCOUNTER.objects.filter((o) => !o.wornBy)).toEqual(arenaObjects(VILLAGE));
  });
  it('puts every caster on its start point', () => {
    for (const c of SAMPLE_ENCOUNTER.casters) expect(c.position).toEqual(VILLAGE.starts[c.id]);
  });
  it('splits the sides with the river', () => {
    expect(VILLAGE.starts.player!.x).toBeLessThan(0);
    expect(VILLAGE.starts.wild!.x).toBeGreaterThan(0);
    expect(isInRiver(VILLAGE, VILLAGE.bridge.center)).toBe(true);
  });
});

describe('validation catches broken layouts', () => {
  it('a prop off the tile', () => {
    const a = clone();
    a.props[0]!.position = { x: 30, y: 0 };
    expect(validateArena(a).some((p) => p.includes('off the tile'))).toBe(true);
  });
  it('a prop in the river', () => {
    const a = clone();
    a.props[0]!.position = { ...a.bridge.center };
    expect(validateArena(a).some((p) => p.includes('in the river'))).toBe(true);
  });
  it('a prop inside a house', () => {
    const a = clone();
    a.props[0]!.position = { ...a.houses[0]!.position };
    expect(validateArena(a).some((p) => p.includes('inside a house'))).toBe(true);
  });
  it('duplicate ids', () => {
    const a = clone();
    a.props[1]!.id = a.props[0]!.id;
    expect(validateArena(a).some((p) => p.includes('Duplicate'))).toBe(true);
  });
  it('a bridge that does not reach both banks', () => {
    const a = clone();
    a.bridge.length = 1;
    expect(validateArena(a)).toContain('The bridge does not reach both banks.');
  });
  it('a bridge away from the river', () => {
    const a = clone();
    a.bridge.center = { x: -8, y: 0 };
    expect(validateArena(a)).toContain('The bridge does not cross the river.');
  });
});

describe('terrain', () => {
  const t = buildTerrain(VILLAGE);
  it('is lower in the river than on the banks', () => {
    expect(heightAt(t, VILLAGE.bridge.center)).toBeLessThan(VILLAGE.river.waterLevel);
    expect(Math.abs(heightAt(t, VILLAGE.starts.player!))).toBeLessThan(0.1);
  });
  it('the profile is flat on the banks and deepest in the bed', () => {
    expect(riverProfile(VILLAGE, { x: -8, y: 0 })).toBe(0);
    expect(riverProfile(VILLAGE, VILLAGE.bridge.center)).toBe(-VILLAGE.river.bedDepth);
  });
  it('is the same every time', () => {
    expect(buildTerrain(VILLAGE).heights).toEqual(t.heights);
  });
  it('covers the whole tile', () => {
    expect(t.cols * t.cell).toBeCloseTo(VILLAGE.tile.width);
    expect(t.rows * t.cell).toBeCloseTo(VILLAGE.tile.depth);
  });
  it('rotated house footprints are respected', () => {
    const h = { id: 'h', position: { x: 0, y: 0 }, width: 4, depth: 1, height: 1, rotation: Math.PI / 2 };
    expect(isInHouse(h, { x: 0, y: 1.8 })).toBe(true);
    expect(isInHouse(h, { x: 1.8, y: 0 })).toBe(false);
  });
});

describe('surface height', () => {
  it('things on the bridge rest on the deck, not the riverbed', async () => {
    const { surfaceHeight } = await import('../../src/world/layout');
    const t = buildTerrain(VILLAGE);
    expect(surfaceHeight(VILLAGE, t, VILLAGE.bridge.center)).toBe(VILLAGE.bridge.deckHeight);
    expect(surfaceHeight(VILLAGE, t, VILLAGE.starts.player!)).toBe(heightAt(t, VILLAGE.starts.player!));
  });
});
