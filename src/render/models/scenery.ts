import * as THREE from 'three';
import { PALETTE as P } from '../../data/palette';
import { seedRng, next } from '../../engine/rng';
import type { Arena, RngState, Tree } from '../../engine/types';
import { merge, part, triangles } from '../geometry';
import { ball, box, cone } from './parts';
import { CLOTH } from './rig';

/** Engine ground (x, y) to scene (x, z): north (+y) runs away from the camera (−z). */
export const toScene = (x: number, y: number, h = 0): THREE.Vector3 => new THREE.Vector3(x, h, -y);

function rand(seed: number): () => number {
  let s: RngState = seedRng(seed);
  return () => {
    const [v, n] = next(s);
    s = n;
    return v;
  };
}

const C = (hex: string) => new THREE.Color(hex);

const CELL = 0.5;
const BED = -0.55;
const WATER = -0.2;
const SOIL_DEPTH = 1.5;

/** Ground height at an engine point: flat meadow, a soft bank, the river channel to the north. */
export function groundHeight(a: Arena, x: number, y: number): number {
  const into = y - a.riverBankY;
  if (into <= -0.4) return 0.02 * Math.sin(x * 0.9) * Math.cos(y * 1.3);
  if (into <= 0.6) {
    const t = (into + 0.4) / 1.0;
    return (1 - t * t * (3 - 2 * t)) * 0 + t * t * (3 - 2 * t) * BED;
  }
  return BED + 0.05 * Math.sin(x * 1.7);
}

/** Top surface with per-face colour, plus the soil skirt that makes it a floating diorama. */
function ground(a: Arena, r: () => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const cols = Math.round((a.maxX - a.minX) / CELL);
  const rows = Math.round((a.maxY - a.minY) / CELL);
  const greens = [C(P.grass), C(P.grassLight), C(P.grassDark), C(P.moss), C(P.clover)];
  const h = (i: number, j: number) => groundHeight(a, a.minX + i * CELL, a.minY + j * CELL);
  const pathCol = C(P.path);
  const onPath = (x: number, y: number) => {
    // A worn track from the farm (south-west) along the bank to the east.
    const py = -3.4 + (x + 9) * 0.28 + Math.sin(x * 0.6) * 0.5;
    return Math.abs(y - py) < 0.45 && x < 6.5;
  };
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
        let c: THREE.Color;
        if (ch < BED * 0.6) c = C(P.riverBed).lerp(C(P.stoneDark), r() * 0.3);
        else if (ch < -0.06) c = C(P.soilTop).lerp(C(P.riverBed), -ch / -BED).lerp(C(P.moss), 0.15 * r());
        else if (onPath(cx, cy)) c = pathCol.clone().lerp(C(P.grassDark), 0.25 + r() * 0.25);
        else {
          // Soft drifts of lighter and darker meadow, with a little jitter per face.
          const n = 0.5 + 0.25 * Math.sin(cx * 0.55 + Math.cos(cy * 0.7)) + 0.25 * Math.sin(cy * 0.9 - cx * 0.3);
          c = C(P.grassDark).lerp(C(P.grassLight), n).lerp(greens[Math.floor(r() * greens.length)]!, 0.12);
        }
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
      const t1 = Math.min(groundHeight(a, x1, y1), 0), t2 = Math.min(groundHeight(a, x2, y2), 0);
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
  return triangles(pos, col);
}

/** The river surface: a grid whose vertices the view ripples each frame. */
export function buildWater(a: Arena): THREE.Mesh {
  const w = a.maxX - a.minX;
  const d = a.maxY - (a.riverBankY - 0.15);
  const geo = new THREE.PlaneGeometry(w, d, Math.round(w / 0.6), Math.round(d / 0.6));
  geo.rotateX(-Math.PI / 2);
  geo.translate((a.minX + a.maxX) / 2, WATER, -(a.riverBankY - 0.15 + d / 2));
  const mat = new THREE.MeshStandardMaterial({ color: P.water, roughness: 0.15, metalness: 0.05, flatShading: true, transparent: true, opacity: 0.88 });
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.name = 'water';
  // Water's own front faces at the tile's east, west and north edges.
  const edge = new THREE.MeshStandardMaterial({ color: P.waterDeep, roughness: 0.3, transparent: true, opacity: 0.85 });
  const depth = WATER - BED + 0.05;
  for (const [x, z, ry, len] of [
    [a.minX, -(a.riverBankY + d / 2 - 0.15), Math.PI / 2, d],
    [a.maxX, -(a.riverBankY + d / 2 - 0.15), -Math.PI / 2, d],
    [(a.minX + a.maxX) / 2, -a.maxY, Math.PI, w],
  ] as const) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(len, depth), edge);
    f.position.set(x, WATER - depth / 2, z);
    f.rotation.y = ry;
    m.add(f);
  }
  return m;
}

/** Ripple the river surface and let foam drift downstream. */
export function animateWater(water: THREE.Mesh, t: number): void {
  const p = water.geometry.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, WATER + Math.sin(x * 1.3 - t * 1.6 + z * 0.7) * 0.025 + Math.cos(z * 2.1 + t * 1.1) * 0.015);
  }
  p.needsUpdate = true;
  water.geometry.computeVertexNormals();
}

function oak(t: Tree, r: () => number): THREE.BufferGeometry {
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

function birch(r: () => number): THREE.BufferGeometry {
  const parts = [part(new THREE.CylinderGeometry(0.08, 0.13, 2.6, 6), P.birchBark, { position: [0, 1.3, 0], rotation: [0, 0, 0.05] })];
  for (let k = 0; k < 6; k++) parts.push(box(0.1, 0.03, 0.02, P.birchMark, [0, 0.3 + k * 0.35, 0.1], [0, r() * 3, 0.2]));
  for (const [x, y, z, s] of [[0, 2.7, 0, 0.6], [0.35, 2.3, 0.1, 0.45], [-0.3, 2.4, -0.1, 0.45], [0.05, 3.15, 0, 0.4]] as const) {
    parts.push(ball(s, r() > 0.5 ? P.birchLeaf : P.oakLeafLight, [x, y, z], [1, 1.15, 1], 0));
  }
  return merge(parts);
}

function pine(r: () => number): THREE.BufferGeometry {
  const parts = [part(new THREE.CylinderGeometry(0.08, 0.14, 0.8, 6), P.bark, { position: [0, 0.4, 0] })];
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const w = 0.95 - k * 0.2;
    parts.push(cone(w, 1.0, k % 2 ? P.pine : P.pineLight, [0, 0.9 + k * 0.6, 0], [0, r() * 2, 0], 7));
  }
  return merge(parts);
}

/** The ground is seen from above and its skirt from the sides: draw both faces. */
const GROUND = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });

export interface Scenery {
  group: THREE.Group;
  water: THREE.Mesh;
  /** Tree meshes by id, so a hit can shake them. */
  trees: Map<string, THREE.Object3D>;
}

export function buildScenery(a: Arena): Scenery {
  const r = rand(77);
  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, name?: string): THREE.Mesh => {
    const m = new THREE.Mesh(geo, CLOTH);
    m.castShadow = true;
    m.receiveShadow = true;
    if (name) m.name = name;
    group.add(m);
    return m;
  };
  const g = new THREE.Mesh(ground(a, r), GROUND);
  g.receiveShadow = true;
  g.name = 'ground';
  group.add(g);

  const water = buildWater(a);
  group.add(water);

  const trees = new Map<string, THREE.Object3D>();
  for (const t of a.trees) {
    const geo = t.id === 'oak' ? oak(t, r) : t.id === 'birch' ? birch(r) : pine(r);
    const m = add(geo, `tree-${t.id}`);
    m.position.copy(toScene(t.pos.x, t.pos.y, groundHeight(a, t.pos.x, t.pos.y)));
    m.rotation.y = r() * Math.PI * 2;
    trees.set(t.id, m);
  }

  const decor: THREE.BufferGeometry[] = [];
  const at = (x: number, y: number, lift = 0): [number, number, number] => [x, groundHeight(a, x, y) + lift, -y];

  // The farm's split-rail fence along the front edge.
  for (let x = a.minX + 0.4; x < -1.5; x += 1.3) {
    decor.push(part(new THREE.CylinderGeometry(0.05, 0.06, 0.8, 5), P.woodDark, { position: at(x, a.minY + 0.35, 0.4) }));
    decor.push(box(1.35, 0.06, 0.05, P.wood, at(x + 0.65, a.minY + 0.35, 0.55), [0, 0, 0.03]));
    decor.push(box(1.35, 0.06, 0.05, P.wood, at(x + 0.65, a.minY + 0.35, 0.28), [0, 0, -0.03]));
  }
  // Wheat at the corner of the field Abel came from.
  for (let k = 0; k < 90; k++) {
    const x = a.minX + 0.2 + r() * 2.6;
    const y = a.minY + 0.7 + r() * 1.3;
    const hgt = 0.45 + r() * 0.25;
    decor.push(cone(0.05, hgt, r() > 0.5 ? P.wheat : P.wheatDark, at(x, y, hgt / 2), [r() * 0.2, 0, r() * 0.2], 4));
  }
  // Stones along the bank.
  for (let k = 0; k < 16; k++) {
    const x = a.minX + 0.5 + r() * (a.maxX - a.minX - 1);
    const y = a.riverBankY - 0.15 + r() * 0.35;
    const s = 0.08 + r() * 0.14;
    decor.push(ball(s, r() > 0.5 ? P.stone : P.stoneDark, at(x, y, s * 0.3), [1.2, 0.7, 1], 0));
  }
  // Reeds at the water's edge.
  for (let k = 0; k < 40; k++) {
    const x = a.minX + 0.3 + r() * (a.maxX - a.minX - 0.6);
    const y = a.riverBankY + 0.15 + r() * 0.3;
    const hgt = 0.4 + r() * 0.35;
    decor.push(cone(0.025, hgt, P.reed, at(x, y, hgt / 2), [r() * 0.3 - 0.15, 0, r() * 0.3 - 0.15], 3));
  }
  // Grass tufts and meadow flowers.
  const flowers = [P.flowerA, P.flowerB, P.flowerC];
  for (let k = 0; k < 140; k++) {
    const x = a.minX + 0.3 + r() * (a.maxX - a.minX - 0.6);
    const y = a.minY + 0.3 + r() * (a.riverBankY - a.minY - 0.8);
    if (k % 3 === 0) {
      decor.push(ball(0.035, flowers[k % 3]!, at(x, y, 0.08)));
      decor.push(cone(0.01, 0.1, P.grassDark, at(x, y, 0.04), [0, 0, 0], 3));
    } else {
      decor.push(cone(0.05, 0.16 + r() * 0.1, r() > 0.5 ? P.grassLight : P.grassDark, at(x, y, 0.08), [r() * 0.4 - 0.2, 0, r() * 0.4 - 0.2], 3));
    }
  }
  // A dropped bundle near the family: they fled the farm with what they could carry.
  decor.push(box(0.4, 0.28, 0.3, P.motherApron, at(7.6, 2.7, 0.14), [0, 0.5, 0]));
  decor.push(box(0.42, 0.05, 0.05, P.leather, at(7.6, 2.7, 0.28), [0, 0.5, 0]));
  add(merge(decor), 'decor');

  return { group, water, trees };
}
