import * as THREE from 'three';
import { PALETTE } from '../../data/palette';
import { TUNING } from '../../data/tuning';
import type { ArenaDef } from '../../data/arenas/types';
import { next, seedRng } from '../../engine/rng';
import type { RngState } from '../../engine/types';
import { isInHouse, isOnPath, terrainVertex, type Terrain } from '../../world/layout';
import { triangles } from '../geometry';

const C = (hex: string) => new THREE.Color(hex);

function makeRand(seed: number): () => number {
  let rng: RngState = seedRng(seed);
  return () => {
    const [v, s] = next(rng);
    rng = s;
    return v;
  };
}

/** Grass-topped terrain surface with the river channel carved in. One colour per face. */
export function buildGround(arena: ArenaDef, t: Terrain): THREE.BufferGeometry {
  const rand = makeRand(arena.decorSeed + 7);
  const pos: number[] = [];
  const col: number[] = [];
  const grass = [C(PALETTE.grass), C(PALETTE.grassLight), C(PALETTE.grassDark), C(PALETTE.moss)];
  const bed = C(PALETTE.riverBed);
  const soil = C(PALETTE.soilTop);
  const path = C(PALETTE.grassDark).lerp(C(PALETTE.soilTop), 0.35);

  const vx = (i: number) => t.minX + i * t.cell;
  const vz = (j: number) => t.minY + j * t.cell;

  for (let j = 0; j < t.rows; j++) {
    for (let i = 0; i < t.cols; i++) {
      const h00 = terrainVertex(t, i, j);
      const h10 = terrainVertex(t, i + 1, j);
      const h01 = terrainVertex(t, i, j + 1);
      const h11 = terrainVertex(t, i + 1, j + 1);
      const quads: [number, number, number][][] = [
        [[vx(i), h00, vz(j)], [vx(i), h01, vz(j + 1)], [vx(i + 1), h10, vz(j)]],
        [[vx(i + 1), h10, vz(j)], [vx(i), h01, vz(j + 1)], [vx(i + 1), h11, vz(j + 1)]],
      ];
      for (const tri of quads) {
        const cx = (tri[0]![0] + tri[1]![0] + tri[2]![0]) / 3;
        const cz = (tri[0]![2] + tri[1]![2] + tri[2]![2]) / 3;
        const ch = (tri[0]![1] + tri[1]![1] + tri[2]![1]) / 3;
        let c: THREE.Color;
        const depth = -ch / arena.river.bedDepth;
        if (depth > 0.55) c = bed.clone().lerp(soil, rand() * 0.15);
        else if (depth > 0.08) c = soil.clone().lerp(bed, depth * 0.6 + rand() * 0.1);
        else if (isOnPath(arena, { x: cx, y: cz })) c = path.clone().lerp(grass[0]!, rand() * 0.3);
        else if (arena.houses.some((h) => isInHouse(h, { x: cx, y: cz }, 0.35))) c = grass[2]!.clone().lerp(soil, 0.25);
        else {
          const r = rand();
          c = (r < 0.55 ? grass[0]! : r < 0.8 ? grass[1]! : r < 0.93 ? grass[2]! : grass[3]!).clone();
        }
        for (const v of tri) {
          pos.push(v[0], v[1], v[2]);
          col.push(c.r, c.g, c.b);
        }
      }
    }
  }
  return triangles(pos, col);
}

/** Layered soil sides plus a jagged underside, so the tile reads as a floating diorama. */
export function buildSoil(arena: ArenaDef, t: Terrain): THREE.BufferGeometry {
  const rand = makeRand(arena.decorSeed + 11);
  const pos: number[] = [];
  const col: number[] = [];
  const depth = arena.tile.soilDepth;
  const bands: { to: number; color: THREE.Color }[] = [
    { to: -0.35, color: C(PALETTE.soilTop) },
    { to: -depth * 0.55, color: C(PALETTE.soilMid) },
    { to: -depth, color: C(PALETTE.soilDeep) },
  ];

  // Perimeter vertices, counter-clockwise seen from above: (x, z, topHeight).
  const ring: [number, number, number][] = [];
  for (let i = 0; i < t.cols; i++) ring.push([t.minX + i * t.cell, t.minY, terrainVertex(t, i, 0)]);
  for (let j = 0; j < t.rows; j++) ring.push([t.minX + t.cols * t.cell, t.minY + j * t.cell, terrainVertex(t, t.cols, j)]);
  for (let i = t.cols; i > 0; i--) ring.push([t.minX + i * t.cell, t.minY + t.rows * t.cell, terrainVertex(t, i, t.rows)]);
  for (let j = t.rows; j > 0; j--) ring.push([t.minX, t.minY + j * t.cell, terrainVertex(t, 0, j)]);

  const quad = (a: number[], b: number[], c: number[], d: number[], color: THREE.Color) => {
    for (const v of [a, b, c, a, c, d]) {
      pos.push(v[0]!, v[1]!, v[2]!);
      col.push(color.r, color.g, color.b);
    }
  };

  // Band edges wobble a little so the strata look natural.
  const wobble = ring.map(() => bands.map(() => (rand() - 0.5) * 0.18));
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k]!;
    const b = ring[(k + 1) % ring.length]!;
    const wa = wobble[k]!;
    const wb = wobble[(k + 1) % ring.length]!;
    let topA = a[2];
    let topB = b[2];
    bands.forEach((band, n) => {
      const last = n === bands.length - 1;
      const botA = last ? band.to : Math.min(topA - 0.05, band.to + wa[n]!);
      const botB = last ? band.to : Math.min(topB - 0.05, band.to + wb[n]!);
      // Outward-facing: going CCW around the ring, wind b→a on top.
      quad([b[0], topB, b[1]], [a[0], topA, a[1]], [a[0], botA, a[1]], [b[0], botB, b[1]], band.color.clone().offsetHSL(0, 0, (rand() - 0.5) * 0.03));
      topA = botA;
      topB = botB;
    });
  }

  // Underside: bottom ring → shrunken, deeper ring → a few hanging points.
  const step = 4; // use every 4th perimeter vertex for a chunkier look
  const bottom = ring.filter((_, k) => k % step === 0).map(([x, z]) => [x, -depth, z] as [number, number, number]);
  const extra = TUNING.scene.underside;
  const inner = bottom.map(([x, , z]) => [x * 0.72, -depth - extra * (0.45 + rand() * 0.4), z * 0.66] as [number, number, number]);
  const core = bottom.map(([x, , z]) => [x * 0.35, -depth - extra * (0.9 + rand() * 0.6), z * 0.3] as [number, number, number]);
  const tip: [number, number, number] = [0, -depth - extra * 2.1, 0];
  const root = C(PALETTE.soilRoot);
  const deep = C(PALETTE.soilDeep);
  const tri = (a: number[], b: number[], c: number[], color: THREE.Color) => {
    for (const v of [a, b, c]) {
      pos.push(v[0]!, v[1]!, v[2]!);
      col.push(color.r, color.g, color.b);
    }
  };
  for (let k = 0; k < bottom.length; k++) {
    const n = (k + 1) % bottom.length;
    const shade = () => deep.clone().lerp(root, 0.3 + rand() * 0.5);
    tri(bottom[n]!, bottom[k]!, inner[k]!, shade());
    tri(bottom[n]!, inner[k]!, inner[n]!, shade());
    tri(inner[n]!, inner[k]!, core[k]!, root.clone().offsetHSL(0, 0, (rand() - 0.5) * 0.04));
    tri(inner[n]!, core[k]!, core[n]!, root.clone().offsetHSL(0, 0, (rand() - 0.5) * 0.04));
    tri(core[n]!, core[k]!, tip, root);
  }
  return triangles(pos, col);
}

/** Water surface over the channel, plus a cut face where the river meets the tile edge. */
export function buildWater(arena: ArenaDef, t: Terrain): THREE.BufferGeometry {
  const level = arena.river.waterLevel;
  const pos: number[] = [];
  const x = (i: number) => t.minX + i * t.cell;
  const z = (j: number) => t.minY + j * t.cell;
  for (let j = 0; j < t.rows; j++) {
    for (let i = 0; i < t.cols; i++) {
      const lowest = Math.min(
        terrainVertex(t, i, j), terrainVertex(t, i + 1, j), terrainVertex(t, i, j + 1), terrainVertex(t, i + 1, j + 1),
      );
      if (lowest >= level) continue;
      pos.push(x(i), level, z(j), x(i), level, z(j + 1), x(i + 1), level, z(j));
      pos.push(x(i + 1), level, z(j), x(i), level, z(j + 1), x(i + 1), level, z(j + 1));
    }
  }
  // Cut faces at the south (j=0) and north (j=rows) edges.
  for (const [j, zSide, flip] of [[0, t.minY, true], [t.rows, t.minY + t.rows * t.cell, false]] as const) {
    for (let i = 0; i < t.cols; i++) {
      const ha = terrainVertex(t, i, j);
      const hb = terrainVertex(t, i + 1, j);
      if (Math.min(ha, hb) >= level) continue;
      const a = [x(i), level, zSide];
      const b = [x(i + 1), level, zSide];
      const c = [x(i + 1), Math.min(level, hb), zSide];
      const d = [x(i), Math.min(level, ha), zSide];
      const quad = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
      for (const v of quad) pos.push(v[0]!, v[1]!, v[2]!);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
