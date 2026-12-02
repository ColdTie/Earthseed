import { describe, expect, it } from 'vitest';
import { VILLAGE } from '../../src/data/arenas/village';
import { TUNING } from '../../src/data/tuning';
import { scatterDecor } from '../../src/world/scatter';
import { isInChannel, isInHouse, isOnPath, isOnTile } from '../../src/world/layout';

describe('decoration scatter', () => {
  const d = scatterDecor(VILLAGE);
  const all = [...d.tufts, ...d.pebbles];
  it('is the same for the same seed', () => {
    expect(scatterDecor(VILLAGE)).toEqual(d);
  });
  it('changes with the seed', () => {
    expect(scatterDecor({ ...VILLAGE, decorSeed: 1 })).not.toEqual(d);
  });
  it('places the requested amounts', () => {
    expect(d.tufts.length).toBe(TUNING.scene.grassTufts);
    expect(d.pebbles.length).toBe(TUNING.scene.pebbles);
  });
  it('stays on the tile and out of the river, houses and path', () => {
    for (const x of all) {
      expect(isOnTile(VILLAGE, x.position)).toBe(true);
      expect(isInChannel(VILLAGE, x.position)).toBe(false);
      expect(isOnPath(VILLAGE, x.position)).toBe(false);
      expect(VILLAGE.houses.some((h) => isInHouse(h, x.position))).toBe(false);
    }
  });
  it('keeps clear of props', () => {
    for (const x of all) {
      for (const p of VILLAGE.props) {
        expect(Math.hypot(x.position.x - p.position.x, x.position.y - p.position.y)).toBeGreaterThan(0.25);
      }
    }
  });
});
