import { describe, expect, it } from 'vitest';
import { dist, isLit, lightRun, litOutline, shadeOf, type Arena, type Vec2 } from '../../src/engine';
import { NIGHT_ARENA, NIGHT_TRACK } from '../../src/data/night';
import { TUNING } from '../../src/data/tuning';

const REACH = TUNING.night.lanternReach;
const O: Vec2 = { x: 0, y: 0 };

/** Open ground with one trunk 3 m east of the lantern. */
const ARENA: Arena = {
  id: 'night',
  minX: -10,
  maxX: 10,
  minY: -10,
  maxY: 10,
  riverBankY: null,
  trees: [{ id: 'trunk', kind: 'oldOak', pos: { x: 3, y: 0 }, radius: 0.5 }],
  blockers: [],
  branchPos: null,
};
const TRUNK = ARENA.trees[0]!;
/** Half the angle the trunk covers, seen from the lantern. */
const HALF = Math.asin(TRUNK.radius / 3);
const along = (angle: number, d: number): Vec2 => ({ x: Math.cos(angle) * d, y: Math.sin(angle) * d });

describe('the lantern', () => {
  it('lights open ground out to its reach, and no further', () => {
    expect(isLit(ARENA, O, { x: 0, y: 4 })).toBe(true);
    expect(isLit(ARENA, O, { x: 0, y: REACH })).toBe(true);
    expect(isLit(ARENA, O, { x: 0, y: REACH + 0.01 })).toBe(false);
    expect(isLit(ARENA, O, { x: -REACH * 0.7, y: -REACH * 0.7 })).toBe(true);
  });

  it('a trunk throws a shadow away from the lantern', () => {
    expect(isLit(ARENA, O, { x: 5, y: 0 })).toBe(false);
    expect(shadeOf(ARENA, O, { x: 5, y: 0 })?.id).toBe('trunk');
    expect(isLit(ARENA, O, along(HALF * 0.8, 5))).toBe(false);
  });

  it('the ground between the lantern and the trunk is lit', () => {
    expect(isLit(ARENA, O, { x: 2.4, y: 0 })).toBe(true);
    expect(shadeOf(ARENA, O, { x: 2.4, y: 0 })).toBeNull();
  });

  it('just past the edge of the shadow is lit', () => {
    expect(isLit(ARENA, O, along(HALF + 0.03, 5))).toBe(true);
    expect(isLit(ARENA, O, along(-HALF - 0.03, 5))).toBe(true);
  });

  it('the light runs to its reach, to a trunk, or to the edge of the tile', () => {
    expect(lightRun(ARENA, O, Math.PI / 2)).toBeCloseTo(REACH);
    expect(lightRun(ARENA, O, 0)).toBeCloseTo(3 - TRUNK.radius);
    expect(lightRun(ARENA, { x: 9, y: 5 }, Math.PI)).toBeCloseTo(REACH);
    expect(lightRun(ARENA, { x: 9, y: 5 }, Math.PI / 2)).toBeCloseTo(5);
    expect(lightRun(ARENA, { x: 9, y: -8 }, -Math.PI / 4)).toBeCloseTo(Math.SQRT2);
  });
});

describe('the lit outline', () => {
  const outline = litOutline(ARENA, O);

  it('goes once around the lantern, bearing by bearing', () => {
    const bearings = outline.map((p) => (Math.atan2(p.y, p.x) + Math.PI * 2) % (Math.PI * 2));
    for (let k = 1; k < bearings.length; k++) expect(bearings[k]!).toBeGreaterThan(bearings[k - 1]!);
    expect(outline.length).toBeGreaterThan(96);
  });

  it('never reaches past the light, and the ground inside it is lit', () => {
    for (const p of outline) {
      expect(dist(O, p)).toBeLessThanOrEqual(REACH + 1e-9);
      expect(isLit(ARENA, O, { x: p.x * 0.98, y: p.y * 0.98 })).toBe(true);
    }
  });

  it('has sharp corners at the edges of a shadow', () => {
    const near = outline.filter((p) => dist(p, TRUNK.pos) < TRUNK.radius + 1e-6);
    const far = outline.filter((p) => Math.abs(Math.atan2(p.y, p.x)) < HALF + 0.01 && dist(O, p) > REACH - 1e-6);
    expect(near.length).toBeGreaterThanOrEqual(2);
    expect(far.length).toBeGreaterThanOrEqual(2);
  });

  it('is cut by every trunk on the night tile within reach of the track', () => {
    for (const at of NIGHT_TRACK.spearman) {
      const shape = litOutline(NIGHT_ARENA, at);
      for (const tree of NIGHT_ARENA.trees) {
        if (dist(at, tree.pos) - tree.radius >= REACH) continue;
        // Some of the outline stops on this trunk.
        expect(shape.some((p) => Math.abs(dist(p, tree.pos) - tree.radius) < 1e-6), `${tree.id} from ${JSON.stringify(at)}`).toBe(true);
      }
    }
  });
});
