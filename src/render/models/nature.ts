import * as THREE from 'three';
import { PALETTE } from '../../data/palette';
import type { ArenaDef, TreeDef } from '../../data/arenas/types';
import { next, seedRng } from '../../engine/rng';
import type { RngState } from '../../engine/types';
import { heightAt, isInChannel, type Terrain } from '../../world/layout';
import type { Decoration } from '../../world/scatter';
import { merge, part } from '../geometry';
import { materials } from '../materials';

function makeRand(seed: number): () => number {
  let rng: RngState = seedRng(seed);
  return () => {
    const [v, s] = next(rng);
    rng = s;
    return v;
  };
}

/** Unit-height pine: trunk and three stacked cones. */
export function pineGeometry(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 6), PALETTE.bark, { position: [0, 0.15, 0] }),
    part(new THREE.ConeGeometry(0.42, 0.45, 7), PALETTE.pine, { position: [0, 0.42, 0] }),
    part(new THREE.ConeGeometry(0.33, 0.4, 7), PALETTE.pineLight, { position: [0, 0.64, 0], rotation: [0, 0.4, 0] }),
    part(new THREE.ConeGeometry(0.22, 0.35, 7), PALETTE.pine, { position: [0, 0.84, 0], rotation: [0, 0.9, 0] }),
  ]);
}

/** Unit-height dead tree: bare trunk with a few broken branches. */
export function deadTreeGeometry(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.04, 0.09, 1, 6), PALETTE.deadWood, { position: [0, 0.5, 0] }),
    part(new THREE.CylinderGeometry(0.02, 0.035, 0.38, 5), PALETTE.deadWood, { position: [0.12, 0.62, 0], rotation: [0, 0, -0.9] }),
    part(new THREE.CylinderGeometry(0.015, 0.03, 0.3, 5), PALETTE.deadWood, { position: [-0.1, 0.78, 0.04], rotation: [0.3, 0, 0.8] }),
    part(new THREE.CylinderGeometry(0.015, 0.025, 0.24, 5), PALETTE.bark, { position: [0.02, 0.45, -0.1], rotation: [-0.9, 0, 0] }),
  ]);
}

function placeTrees(mesh: THREE.InstancedMesh, trees: TreeDef[], t: Terrain, rand: () => number): void {
  const m = new THREE.Matrix4();
  trees.forEach((tree, k) => {
    const y = heightAt(t, tree.position) - 0.03;
    const s = tree.height;
    const girth = tree.type === 'pine' ? s * (0.85 + rand() * 0.2) : s * 1.2;
    m.compose(
      new THREE.Vector3(tree.position.x, y, tree.position.y),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2),
      new THREE.Vector3(girth, s, girth),
    );
    mesh.setMatrixAt(k, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
}

/** One instanced mesh per tree type. */
export function buildTrees(arena: ArenaDef, t: Terrain): THREE.InstancedMesh[] {
  const rand = makeRand(arena.decorSeed + 41);
  const out: THREE.InstancedMesh[] = [];
  for (const [type, geo] of [['pine', pineGeometry()], ['dead', deadTreeGeometry()]] as const) {
    const trees = arena.trees.filter((x) => x.type === type);
    if (trees.length === 0) continue;
    const mesh = new THREE.InstancedMesh(geo, materials().flat, trees.length);
    mesh.name = `trees-${type}`;
    placeTrees(mesh, trees, t, rand);
    out.push(mesh);
  }
  return out;
}

/** Cobblestones along the path, skipping the river (the bridge covers it). */
export function buildCobbles(arena: ArenaDef, t: Terrain): THREE.InstancedMesh {
  const rand = makeRand(arena.decorSeed + 51);
  const spots: { x: number; y: number; r: number; s: number }[] = [];
  const pts = arena.path.points;
  const spacing = 0.36;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k]!;
    const b = pts[k + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const nrm = { x: -dir.y, y: dir.x };
    for (let d = 0; d < len; d += spacing) {
      for (let w = -arena.path.width / 2 + 0.2; w <= arena.path.width / 2 - 0.15; w += spacing) {
        const x = a.x + dir.x * d + nrm.x * w + (rand() - 0.5) * 0.12;
        const y = a.y + dir.y * d + nrm.y * w + (rand() - 0.5) * 0.12;
        if (Math.abs(x) > arena.tile.width / 2 - 0.2 || Math.abs(y) > arena.tile.depth / 2 - 0.2) continue;
        if (isInChannel(arena, { x, y }, 0.25)) continue;
        if (rand() < 0.12) continue; // gaps where grass creeps in
        spots.push({ x, y, r: Math.atan2(dir.y, dir.x) + (rand() - 0.5) * 0.5, s: 0.8 + rand() * 0.4 });
      }
    }
  }
  const geo = part(new THREE.BoxGeometry(0.28, 0.06, 0.24), '#ffffff');
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, materials().instanced, spots.length);
  mesh.name = 'cobbles';
  const m = new THREE.Matrix4();
  const tints = [PALETTE.cobble, PALETTE.stone, PALETTE.stoneDark];
  spots.forEach((p, k) => {
    m.compose(
      new THREE.Vector3(p.x, heightAt(t, p) + 0.02, p.y),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.r),
      new THREE.Vector3(p.s, 1, p.s),
    );
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, new THREE.Color(tints[Math.floor(rand() * tints.length)]!));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Grass tufts and pebbles from the deterministic scatter. */
export function buildDecor(arena: ArenaDef, t: Terrain, decor: { tufts: Decoration[]; pebbles: Decoration[] }): THREE.InstancedMesh[] {
  const rand = makeRand(arena.decorSeed + 61);
  const tuftGeo = merge([
    part(new THREE.ConeGeometry(0.05, 0.32, 4), '#ffffff', { position: [0, 0.14, 0], rotation: [0, 0, 0.25] }),
    part(new THREE.ConeGeometry(0.05, 0.4, 4), '#ffffff', { position: [0.05, 0.18, 0.03], rotation: [0.15, 0, -0.1] }),
    part(new THREE.ConeGeometry(0.045, 0.28, 4), '#ffffff', { position: [-0.05, 0.12, -0.02], rotation: [-0.2, 0, 0.35] }),
  ]);
  const pebbleGeo = part(new THREE.IcosahedronGeometry(0.09, 0), '#ffffff', { scale: [1, 0.6, 1.2] });
  pebbleGeo.computeVertexNormals();

  const build = (geo: THREE.BufferGeometry, items: Decoration[], tints: string[], name: string, lift: number) => {
    const mesh = new THREE.InstancedMesh(geo, materials().instanced, items.length);
    mesh.name = name;
    const m = new THREE.Matrix4();
    items.forEach((d, k) => {
      m.compose(
        new THREE.Vector3(d.position.x, heightAt(t, d.position) + lift, d.position.y),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.rotation),
        new THREE.Vector3(d.scale, d.scale, d.scale),
      );
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, new THREE.Color(tints[Math.floor(rand() * tints.length)]!));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  return [
    build(tuftGeo, decor.tufts, [PALETTE.grassLight, PALETTE.grass, PALETTE.moss], 'tufts', -0.02),
    build(pebbleGeo, decor.pebbles, [PALETTE.stone, PALETTE.stoneDark, PALETTE.cobble], 'pebbles', 0.02),
  ];
}
