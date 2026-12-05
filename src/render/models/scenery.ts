import * as THREE from 'three';
import { PALETTE as P } from '../../data/palette';
import type { Arena } from '../../engine/types';
import { merge, part } from '../geometry';
import { buildForest } from './forest';
import { ball, box, cone } from './parts';
import { CLOTH } from './rig';
import { BED, birch, buildGround, C, groundHeight, oak, pine, rand, toScene, WATER, type Scenery } from './tile';

export { groundHeight, toScene, type Scenery } from './tile';

/** Each mission's tile: the riverbank meadow by day, or the forest camp at night. */
export function buildScenery(a: Arena): Scenery {
  return a.id === 'night' ? buildForest(a) : buildRiverbank(a);
}

/** The riverbank's ground: meadow, a worn track from the farm, the bank and the river bed. */
function meadowPaint(r: () => number) {
  const greens = [C(P.grass), C(P.grassLight), C(P.grassDark), C(P.moss), C(P.clover)];
  const pathCol = C(P.path);
  const onPath = (x: number, y: number) => {
    // A worn track from the farm (south-west) along the bank to the east.
    const py = -3.4 + (x + 9) * 0.28 + Math.sin(x * 0.6) * 0.5;
    return Math.abs(y - py) < 0.45 && x < 6.5;
  };
  return (cx: number, cy: number, ch: number): THREE.Color => {
    if (ch < BED * 0.6) return C(P.riverBed).lerp(C(P.stoneDark), r() * 0.3);
    if (ch < -0.06) return C(P.soilTop).lerp(C(P.riverBed), -ch / -BED).lerp(C(P.moss), 0.15 * r());
    if (onPath(cx, cy)) return pathCol.clone().lerp(C(P.grassDark), 0.25 + r() * 0.25);
    // Soft drifts of lighter and darker meadow, with a little jitter per face.
    const n = 0.5 + 0.25 * Math.sin(cx * 0.55 + Math.cos(cy * 0.7)) + 0.25 * Math.sin(cy * 0.9 - cx * 0.3);
    return C(P.grassDark).lerp(C(P.grassLight), n).lerp(greens[Math.floor(r() * greens.length)]!, 0.12);
  };
}

/** The river surface: a grid whose vertices ripple each frame. */
function buildWater(a: Arena, bankY: number): THREE.Mesh {
  const w = a.maxX - a.minX;
  const d = a.maxY - (bankY - 0.15);
  const geo = new THREE.PlaneGeometry(w, d, Math.round(w / 0.6), Math.round(d / 0.6));
  geo.rotateX(-Math.PI / 2);
  geo.translate((a.minX + a.maxX) / 2, WATER, -(bankY - 0.15 + d / 2));
  const mat = new THREE.MeshStandardMaterial({ color: P.water, roughness: 0.15, metalness: 0.05, flatShading: true, transparent: true, opacity: 0.88 });
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.name = 'water';
  // Water's own front faces at the tile's east, west and north edges.
  const edge = new THREE.MeshStandardMaterial({ color: P.waterDeep, roughness: 0.3, transparent: true, opacity: 0.85 });
  const depth = WATER - BED + 0.05;
  for (const [x, z, ry, len] of [
    [a.minX, -(bankY + d / 2 - 0.15), Math.PI / 2, d],
    [a.maxX, -(bankY + d / 2 - 0.15), -Math.PI / 2, d],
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
function animateWater(water: THREE.Mesh, t: number): void {
  const p = water.geometry.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, WATER + Math.sin(x * 1.3 - t * 1.6 + z * 0.7) * 0.025 + Math.cos(z * 2.1 + t * 1.1) * 0.015);
  }
  p.needsUpdate = true;
  water.geometry.computeVertexNormals();
}

function buildRiverbank(a: Arena): Scenery {
  const bankY = a.riverBankY ?? a.maxY;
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
  group.add(buildGround(a, meadowPaint(r), r));

  const water = buildWater(a, bankY);
  group.add(water);

  const trees = new Map<string, THREE.Object3D>();
  for (const t of a.trees) {
    const geo = t.kind === 'oak' || t.kind === 'oldOak' ? oak(r) : t.kind === 'birch' ? birch(r) : pine(r);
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
    const y = bankY - 0.15 + r() * 0.35;
    const s = 0.08 + r() * 0.14;
    decor.push(ball(s, r() > 0.5 ? P.stone : P.stoneDark, at(x, y, s * 0.3), [1.2, 0.7, 1], 0));
  }
  // Reeds at the water's edge.
  for (let k = 0; k < 40; k++) {
    const x = a.minX + 0.3 + r() * (a.maxX - a.minX - 0.6);
    const y = bankY + 0.15 + r() * 0.3;
    const hgt = 0.4 + r() * 0.35;
    decor.push(cone(0.025, hgt, P.reed, at(x, y, hgt / 2), [r() * 0.3 - 0.15, 0, r() * 0.3 - 0.15], 3));
  }
  // Grass tufts and meadow flowers.
  const flowers = [P.flowerA, P.flowerB, P.flowerC];
  for (let k = 0; k < 140; k++) {
    const x = a.minX + 0.3 + r() * (a.maxX - a.minX - 0.6);
    const y = a.minY + 0.3 + r() * (bankY - a.minY - 0.8);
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

  return { group, trees, canopies: [], animate: (t) => animateWater(water, t), fold: () => {} };
}
