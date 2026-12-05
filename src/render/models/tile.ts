import * as THREE from 'three';
import { PALETTE as P } from '../../data/palette';
import { next, seedRng } from '../../engine/rng';
import type { Arena, RngState } from '../../engine/types';
import { merge, part, triangles } from '../geometry';
import { ball, box, cone } from './parts';

/**
 * What every mission's tile shares: the ground and its soil skirt, the height of the ground, and the
 * smaller trees. Each mission paints its own ground and dresses it (scenery.ts, forest.ts).
 */

/** Engine ground (x, y) to scene (x, z): north (+y) runs away from the camera (−z). */
export const toScene = (x: number, y: number, h = 0): THREE.Vector3 => new THREE.Vector3(x, h, -y);

/** A seeded stream of numbers in [0, 1), so the same tile is built every time. */
export function rand(seed: number): () => number {
  let s: RngState = seedRng(seed);
  return () => {
    const [v, n] = next(s);
    s = n;
    return v;
  };
}

export const C = (hex: string): THREE.Color => new THREE.Color(hex);

const CELL = 0.5;
/** The river bed, below the meadow. */
export const BED = -0.55;
/** The river's surface. */
export const WATER = -0.2;
const SOIL_DEPTH = 1.5;

/** Ground height at an engine point: a flat meadow running down a soft bank into the river, or a level forest floor. */
export function groundHeight(a: Arena, x: number, y: number): number {
  if (a.riverBankY === null) return 0.012 * Math.sin(x * 1.1 + 0.4) * Math.cos(y * 1.3 - 0.2);
  const into = y - a.riverBankY;
  if (into <= -0.4) return 0.02 * Math.sin(x * 0.9) * Math.cos(y * 1.3);
  if (into <= 0.6) {
    const t = (into + 0.4) / 1.0;
    return t * t * (3 - 2 * t) * BED;
  }
  return BED + 0.05 * Math.sin(x * 1.7);
}

/** The colour of one face of the ground, from its centre (engine x, y) and height. */
export type Paint = (x: number, y: number, h: number) => THREE.Color;

/** The top surface with a colour per face, plus the soil skirt that makes the tile a floating diorama. */
export function buildGround(a: Arena, paint: Paint, r: () => number): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const cols = Math.round((a.maxX - a.minX) / CELL);
  const rows = Math.round((a.maxY - a.minY) / CELL);
  const h = (i: number, j: number) => groundHeight(a, a.minX + i * CELL, a.minY + j * CELL);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x0 = a.minX + i * CELL;
      const y0 = a.minY + j * CELL;
      const q = [
        [x0, y0, h(i, j)],
        [x0 + CELL, y0, h(i + 1, j)],
        [x0 + CELL, y0 + CELL, h(i + 1, j + 1)],
        [x0, y0 + CELL, h(i, j + 1)],
      ] as const;
      for (const tri of [[0, 1, 2], [0, 2, 3]] as const) {
        const ps = tri.map((k) => q[k]!);
        const cx = (ps[0]![0] + ps[1]![0] + ps[2]![0]) / 3;
        const cy = (ps[0]![1] + ps[1]![1] + ps[2]![1]) / 3;
        const ch = (ps[0]![2] + ps[1]![2] + ps[2]![2]) / 3;
        const c = paint(cx, cy, ch);
        // Triangles wind so they face up in scene space (z = −y).
        for (const k of [0, 1, 2]) {
          const p = ps[k]!;
          pos.push(p[0], p[2], -p[1]);
          col.push(c.r, c.g, c.b);
        }
      }
    }
  }
  // Soil skirt: layered bands down each side.
  const bands = [C(P.soilTop), C(P.soilMid), C(P.soilDeep), C(P.soilRoot)];
  const side = (ax: number, ay: number, bx: number, by: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / CELL));
    for (let k = 0; k < n; k++) {
      const x1 = ax + ((bx - ax) * k) / n, y1 = ay + ((by - ay) * k) / n;
      const x2 = ax + ((bx - ax) * (k + 1)) / n, y2 = ay + ((by - ay) * (k + 1)) / n;
      const t1 = Math.min(groundHeight(a, x1, y1), 0.02), t2 = Math.min(groundHeight(a, x2, y2), 0.02);
      const levels = [0, 0.18, 0.55, 1.0, SOIL_DEPTH].map((d) => -d);
      for (let L = 0; L < 4; L++) {
        const top1 = L === 0 ? t1 : levels[L]!, top2 = L === 0 ? t2 : levels[L]!;
        const bot = levels[L + 1]! - (L === 3 ? 0.15 * Math.sin(x1 * 3 + y1) : 0);
        const c = bands[L]!.clone().multiplyScalar(0.92 + r() * 0.1);
        const quad = [
          [x1, top1, y1], [x2, top2, y2], [x2, bot, y2],
          [x1, top1, y1], [x2, bot, y2], [x1, bot, y1],
        ];
        for (const p of quad) {
          pos.push(p[0]!, p[1]!, -p[2]!);
          col.push(c.r, c.g, c.b);
        }
      }
    }
  };
  side(a.minX, a.minY, a.maxX, a.minY); // south (front)
  side(a.maxX, a.minY, a.maxX, a.maxY); // east
  side(a.maxX, a.maxY, a.minX, a.maxY); // north
  side(a.minX, a.maxY, a.minX, a.minY); // west
  const g = new THREE.Mesh(triangles(pos, col), GROUND);
  g.receiveShadow = true;
  g.name = 'ground';
  return g;
}

/** The ground is seen from above and its skirt from the sides: draw both faces. */
const GROUND = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });

/** A tree's crown that fades when someone stands behind it, seen from the camera. */
export interface Canopy {
  mesh: THREE.Mesh;
  /** The crown's middle, in scene space. */
  centre: THREE.Vector3;
  radius: number;
}

export interface Scenery {
  group: THREE.Group;
  /** Tree meshes by id, so a hit can shake them. */
  trees: Map<string, THREE.Object3D>;
  canopies: Canopy[];
  /** Moving water, a flickering fire. `t` is game seconds. */
  animate(t: number): void;
  /** Throw back the blanket of whoever slept under it: 0 tucked in, 1 thrown back. */
  fold(sleeper: string, u: number): void;
}

/** The meadow oak by the riverbank. */
export function oak(r: () => number): THREE.BufferGeometry {
  const parts = [
    part(new THREE.CylinderGeometry(0.16, 0.3, 1.5, 7), P.bark, { position: [0, 0.75, 0] }),
    part(new THREE.CylinderGeometry(0.06, 0.11, 0.9, 5), P.bark, { position: [0.3, 1.55, 0.05], rotation: [0, 0, -0.7] }),
    part(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 5), P.bark, { position: [-0.28, 1.6, -0.1], rotation: [0.2, 0, 0.75] }),
  ];
  const clumps: [number, number, number, number][] = [
    [0, 2.45, 0, 1.0], [0.75, 2.1, 0.2, 0.75], [-0.7, 2.15, -0.15, 0.8], [0.2, 2.2, -0.7, 0.75], [-0.2, 2.15, 0.7, 0.7], [0.1, 2.95, 0.1, 0.6],
  ];
  for (const [x, y, z, s] of clumps) {
    parts.push(ball(s, r() > 0.5 ? P.oakLeaf : P.oakLeafLight, [x, y, z], [1, 0.8, 1], 0));
  }
  return merge(parts);
}

export function birch(r: () => number): THREE.BufferGeometry {
  const parts = [part(new THREE.CylinderGeometry(0.08, 0.13, 2.6, 6), P.birchBark, { position: [0, 1.3, 0], rotation: [0, 0, 0.05] })];
  for (let k = 0; k < 6; k++) parts.push(box(0.1, 0.03, 0.02, P.birchMark, [0, 0.3 + k * 0.35, 0.1], [0, r() * 3, 0.2]));
  for (const [x, y, z, s] of [[0, 2.7, 0, 0.6], [0.35, 2.3, 0.1, 0.45], [-0.3, 2.4, -0.1, 0.45], [0.05, 3.15, 0, 0.4]] as const) {
    parts.push(ball(s, r() > 0.5 ? P.birchLeaf : P.oakLeafLight, [x, y, z], [1, 1.15, 1], 0));
  }
  return merge(parts);
}

export function pine(r: () => number): THREE.BufferGeometry {
  const parts = [part(new THREE.CylinderGeometry(0.08, 0.14, 0.8, 6), P.bark, { position: [0, 0.4, 0] })];
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const w = 0.95 - k * 0.2;
    parts.push(cone(w, 1.0, k % 2 ? P.pine : P.pineLight, [0, 0.9 + k * 0.6, 0], [0, r() * 2, 0], 7));
  }
  return merge(parts);
}
