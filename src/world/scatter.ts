import { TUNING } from '../data/tuning';
import type { ArenaDef, Point } from '../data/arenas/types';
import { next, seedRng } from '../engine/rng';
import type { RngState } from '../engine/types';
import { isInChannel, isInHouse, isOnPath, isOnTile, propRadius } from './layout';

export interface Decoration {
  position: Point;
  scale: number;
  rotation: number;
}

export interface Scatter {
  tufts: Decoration[];
  pebbles: Decoration[];
}

/** Things decoration must keep clear of: props, trees and start points. */
function blockers(arena: ArenaDef): { p: Point; r: number }[] {
  const clear = TUNING.scene.decorClearance;
  return [
    ...arena.props.filter((p) => p.shape !== 'bridge' && p.shape !== 'grass' && p.shape !== 'riverStrip').map((p) => ({ p: p.position, r: propRadius(p) + clear })),
    ...arena.trees.map((t) => ({ p: t.position, r: 0.6 + clear })),
    ...Object.values(arena.starts).map((p) => ({ p, r: 0.4 + clear })),
  ];
}

export function canDecorate(arena: ArenaDef, p: Point, avoid = blockers(arena)): boolean {
  if (!isOnTile(arena, p, 0.25)) return false;
  if (isInChannel(arena, p, 0.15)) return false;
  if (isOnPath(arena, p, 0.15)) return false;
  if (arena.houses.some((h) => isInHouse(h, p, 0.25))) return false;
  return !avoid.some((b) => Math.hypot(b.p.x - p.x, b.p.y - p.y) < b.r);
}

/** Deterministic grass tufts and pebbles from the arena's decoration seed. */
export function scatterDecor(arena: ArenaDef): Scatter {
  let rng: RngState = seedRng(arena.decorSeed + 1);
  const rand = (): number => {
    const [v, s] = next(rng);
    rng = s;
    return v;
  };
  const avoid = blockers(arena);
  const place = (count: number, minScale: number, maxScale: number): Decoration[] => {
    const out: Decoration[] = [];
    for (let tries = 0; out.length < count && tries < count * 20; tries++) {
      const p = { x: (rand() - 0.5) * arena.tile.width, y: (rand() - 0.5) * arena.tile.depth };
      const scale = minScale + rand() * (maxScale - minScale);
      const rotation = rand() * Math.PI * 2;
      if (canDecorate(arena, p, avoid)) out.push({ position: p, scale, rotation });
    }
    return out;
  };
  return {
    tufts: place(TUNING.scene.grassTufts, 0.7, 1.4),
    pebbles: place(TUNING.scene.pebbles, 0.6, 1.3),
  };
}
