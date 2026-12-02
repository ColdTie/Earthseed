import * as THREE from 'three';
import { PALETTE } from '../../data/palette';
import type { ArenaDef, HouseDef } from '../../data/arenas/types';
import { next, seedRng } from '../../engine/rng';
import type { RngState } from '../../engine/types';
import { heightAt, type Terrain } from '../../world/layout';
import { merge, part } from '../geometry';

function makeRand(seed: number): () => number {
  let rng: RngState = seedRng(seed);
  return () => {
    const [v, s] = next(rng);
    rng = s;
    return v;
  };
}

/** Wooden bridge: plank deck, two beams, posts down to the bed, and rails. */
export function buildBridge(arena: ArenaDef, t: Terrain): THREE.BufferGeometry {
  const rand = makeRand(arena.decorSeed + 21);
  const { center, length, width, deckHeight } = arena.bridge;
  const parts: THREE.BufferGeometry[] = [];
  const plankW = 0.3;
  const count = Math.round(length / plankW);
  for (let k = 0; k < count; k++) {
    const x = center.x - length / 2 + plankW * (k + 0.5);
    const color = rand() < 0.3 ? PALETTE.woodDark : PALETTE.wood;
    parts.push(part(new THREE.BoxGeometry(plankW * 0.9, 0.08, width * (0.94 + rand() * 0.08)), color, {
      position: [x, deckHeight - 0.04 + (rand() - 0.5) * 0.02, center.y + (rand() - 0.5) * 0.06],
      rotation: [0, (rand() - 0.5) * 0.05, 0],
    }));
  }
  for (const side of [-1, 1]) {
    const z = center.y + side * (width / 2 - 0.15);
    parts.push(part(new THREE.BoxGeometry(length, 0.14, 0.14), PALETTE.woodDark, { position: [center.x, deckHeight - 0.15, z] }));
    // Rails and posts.
    const railZ = center.y + side * (width / 2 - 0.05);
    parts.push(part(new THREE.BoxGeometry(length * 0.98, 0.07, 0.08), PALETTE.wood, { position: [center.x, deckHeight + 0.55, railZ] }));
    const posts = 5;
    for (let k = 0; k < posts; k++) {
      const x = center.x - length / 2 + 0.15 + (k * (length - 0.3)) / (posts - 1);
      const ground = heightAt(t, { x, y: railZ });
      const bottom = Math.min(ground, deckHeight - 0.2) - 0.1;
      const top = deckHeight + 0.62;
      parts.push(part(new THREE.BoxGeometry(0.12, top - bottom, 0.12), PALETTE.woodDark, { position: [x, (top + bottom) / 2, railZ] }));
    }
  }
  return merge(parts);
}

function gableRoof(w: number, d: number, rise: number): THREE.BufferGeometry {
  // Ridge along local x. Two slopes plus two gable triangles.
  const hw = w / 2;
  const hd = d / 2;
  const v = [
    // slopes
    -hw, 0, hd, hw, 0, hd, hw, rise, 0, -hw, 0, hd, hw, rise, 0, -hw, rise, 0,
    hw, 0, -hd, -hw, 0, -hd, -hw, rise, 0, hw, 0, -hd, -hw, rise, 0, hw, rise, 0,
    // gables
    hw, 0, hd, hw, 0, -hd, hw, rise, 0, -hw, 0, -hd, -hw, 0, hd, -hw, rise, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return g;
}

function house(h: HouseDef, t: Terrain, rand: () => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = heightAt(t, h.position) - 0.05;
  const { width: w, depth: d, height: ht } = h;
  // Stone walls, slightly darker plinth with moss.
  parts.push(part(new THREE.BoxGeometry(w, ht, d), PALETTE.stone, { position: [0, base + ht / 2, 0] }));
  parts.push(part(new THREE.BoxGeometry(w + 0.08, 0.3, d + 0.08), PALETTE.stoneDark, { position: [0, base + 0.15, 0] }));
  for (let k = 0; k < 3; k++) {
    const sx = (rand() - 0.5) * w * 0.8;
    parts.push(part(new THREE.BoxGeometry(0.5 + rand() * 0.5, 0.18, 0.06), PALETTE.moss, {
      position: [sx, base + 0.3 + rand() * 0.5, d / 2 + 0.03],
    }));
  }
  // Corner stones.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(part(new THREE.BoxGeometry(0.18, ht, 0.18), PALETTE.stoneDark, { position: [sx * (w / 2), base + ht / 2, sz * (d / 2)] }));
  }
  // Door and windows on the front (+z) face.
  parts.push(part(new THREE.BoxGeometry(0.5, 0.9, 0.06), PALETTE.door, { position: [w * 0.15, base + 0.45, d / 2 + 0.03] }));
  parts.push(part(new THREE.BoxGeometry(0.36, 0.32, 0.06), PALETTE.door, { position: [-w * 0.25, base + ht * 0.62, d / 2 + 0.03] }));
  parts.push(part(new THREE.BoxGeometry(0.06, 0.32, 0.36), PALETTE.door, { position: [w / 2 + 0.03, base + ht * 0.62, 0] }));
  // Terracotta roof with overhang, ridge cap and a chimney.
  const rise = d * 0.55;
  parts.push(part(gableRoof(w + 0.4, d + 0.5, rise), PALETTE.roof, { position: [0, base + ht, 0] }));
  parts.push(part(new THREE.BoxGeometry(w + 0.45, 0.1, 0.16), PALETTE.roofDark, { position: [0, base + ht + rise, 0] }));
  parts.push(part(new THREE.BoxGeometry(0.34, 0.8, 0.34), PALETTE.stoneDark, { position: [-w * 0.3, base + ht + rise * 0.7, -d * 0.18] }));
  const g = merge(parts);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(-h.rotation));
  g.translate(h.position.x, 0, h.position.y);
  return g;
}

/** All houses merged into one geometry (one draw call). */
export function buildHouses(arena: ArenaDef, t: Terrain): THREE.BufferGeometry {
  const rand = makeRand(arena.decorSeed + 31);
  return merge(arena.houses.map((h) => house(h, t, rand)));
}
