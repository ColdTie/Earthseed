import * as THREE from 'three';
import { PALETTE } from '../../data/palette';
import type { PropDef } from '../../data/arenas/types';
import type { Caster } from '../../engine/types';
import { next, seedRng } from '../../engine/rng';
import type { RngState } from '../../engine/types';
import { barrelHalfHeight, logRadius } from '../../physics/world';
import { hashSeed, merge, part, prep } from '../geometry';
import { deadTreeGeometry } from './nature';

function makeRand(seed: number): () => number {
  let rng: RngState = seedRng(seed);
  return () => {
    const [v, s] = next(rng);
    rng = s;
    return v;
  };
}

/** A lumpy low-poly rock centred on its physics body. */
function rockGeometry(prop: PropDef): THREE.BufferGeometry {
  const rand = makeRand(hashSeed(prop.id));
  const ico = new THREE.DodecahedronGeometry(1, 0);
  const p = ico.attributes.position!;
  // Displace shared corners consistently by keying on rounded position.
  const offsets = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!offsets.has(key)) offsets.set(key, 0.7 + rand() * 0.45);
    const k = offsets.get(key)!;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  const g = part(ico, PALETTE.stone, { scale: [prop.size * 1.0, prop.size * 0.72, prop.size * 0.88], rotation: [0.2, rand() * 6, 0.1] });
  // Darker underside faces.
  const col = g.attributes.color!;
  const pos = g.attributes.position!;
  const dark = new THREE.Color(PALETTE.stoneDark);
  for (let i = 0; i < pos.count; i += 3) {
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    if (cy < -prop.size * 0.2) for (let v = 0; v < 3; v++) col.setXYZ(i + v, dark.r, dark.g, dark.b);
  }
  g.computeVertexNormals();
  return g;
}

function logGeometry(prop: PropDef): THREE.BufferGeometry {
  const r = logRadius(prop);
  const len = prop.size;
  return merge([
    part(new THREE.CylinderGeometry(r, r * 1.05, len, 7, 1, true), PALETTE.bark, { rotation: [0, 0, Math.PI / 2] }),
    part(new THREE.CircleGeometry(r * 0.98, 7), PALETTE.wood, { position: [len / 2, 0, 0], rotation: [0, Math.PI / 2, 0] }),
    part(new THREE.CircleGeometry(r * 1.03, 7), PALETTE.wood, { position: [-len / 2, 0, 0], rotation: [0, -Math.PI / 2, 0] }),
    part(new THREE.CylinderGeometry(0.03, 0.05, 0.25, 5), PALETTE.bark, { position: [len * 0.15, r * 0.9, 0], rotation: [0.3, 0, 0.2] }),
  ]);
}

function barrelGeometry(prop: PropDef): THREE.BufferGeometry {
  const r = prop.size;
  const h = barrelHalfHeight(prop) * 2;
  return merge([
    part(new THREE.CylinderGeometry(r * 0.92, r * 0.92, h, 10), PALETTE.barrel),
    part(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.06, 10), PALETTE.barrelBand, { position: [0, h * 0.3, 0] }),
    part(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.06, 10), PALETTE.barrelBand, { position: [0, -h * 0.3, 0] }),
    part(new THREE.CircleGeometry(r * 0.8, 10), PALETTE.water, { position: [0, h / 2 - 0.04, 0], rotation: [-Math.PI / 2, 0, 0] }),
  ]);
}

function puddleGeometry(prop: PropDef): THREE.BufferGeometry {
  const rand = makeRand(hashSeed(prop.id));
  const circle = new THREE.CircleGeometry(prop.size, 9);
  const p = circle.attributes.position!;
  for (let i = 1; i < p.count; i++) {
    const k = 0.75 + rand() * 0.35;
    p.setXY(i, p.getX(i) * k, p.getY(i) * k * 0.8);
  }
  const g = part(circle, PALETTE.water, { rotation: [-Math.PI / 2, 0, 0] });
  g.computeVertexNormals();
  return g;
}

/** A patch of dry meadow grass: a low ragged mat with a few stiff tufts. */
function grassGeometry(prop: PropDef): THREE.BufferGeometry {
  const rand = makeRand(hashSeed(prop.id));
  const circle = new THREE.CircleGeometry(prop.size, 8);
  const p = circle.attributes.position!;
  for (let i = 1; i < p.count; i++) {
    const k = 0.72 + rand() * 0.4;
    p.setXY(i, p.getX(i) * k, p.getY(i) * k);
  }
  const parts = [part(circle, PALETTE.dryGrass, { rotation: [-Math.PI / 2, 0, 0] })];
  for (let k = 0; k < 5; k++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * prop.size * 0.7;
    const h = 0.14 + rand() * 0.14;
    parts.push(part(new THREE.ConeGeometry(0.05, h, 4), k % 2 ? PALETTE.dryGrass : PALETTE.dryGrassDark, { position: [Math.cos(a) * r, h / 2, Math.sin(a) * r] }));
  }
  const g = merge(parts);
  g.computeVertexNormals();
  return g;
}

/** A strip of the river's surface: a thin slab you can freeze into a crossing. */
function riverStripGeometry(prop: PropDef): THREE.BufferGeometry {
  return part(new THREE.BoxGeometry(prop.size * 2, 0.08, 1.5), PALETTE.ice);
}

/** Geometry for a prop, centred on its physics body origin. */
export function propGeometry(prop: PropDef): THREE.BufferGeometry {
  switch (prop.shape) {
    case 'boulder':
    case 'rock':
      return rockGeometry(prop);
    case 'log':
      return logGeometry(prop);
    case 'barrel':
      return barrelGeometry(prop);
    case 'puddle':
      return puddleGeometry(prop);
    case 'deadTree': {
      const g = deadTreeGeometry();
      g.scale(prop.size * 1.2, prop.size, prop.size * 1.2);
      return g;
    }
    case 'bridge':
      return new THREE.BufferGeometry(); // drawn by buildBridge
    case 'grass':
      return grassGeometry(prop);
    case 'riverStrip':
      return riverStripGeometry(prop);
  }
}

/** A villager: smaller than a mage, no hat, a bundle on the back. Origin at the feet. */
export function villagerGeometry(): THREE.BufferGeometry {
  const g = merge([
    part(new THREE.ConeGeometry(0.27, 0.85, 7), PALETTE.robeVillager, { position: [0, 0.425, 0] }),
    part(new THREE.IcosahedronGeometry(0.14, 0), PALETTE.skin, { position: [0, 0.98, 0] }),
    part(new THREE.BoxGeometry(0.26, 0.24, 0.16), PALETTE.wood, { position: [0, 0.62, -0.18] }),
  ]);
  return g;
}

const ROBES = { player: PALETTE.robePlayer, enemy: PALETTE.robeEnemy } as const;

/** Placeholder mage: robe, head, pointed hat. Origin at the feet. */
export function mageGeometry(caster: Pick<Caster, 'side' | 'id'>, isAdd = false): THREE.BufferGeometry {
  const robe = isAdd ? PALETTE.robeAdd : ROBES[caster.side];
  const scale = isAdd ? 0.88 : 1;
  const g = merge([
    part(new THREE.ConeGeometry(0.36, 1.15, 8), robe, { position: [0, 0.575, 0] }),
    part(new THREE.CylinderGeometry(0.2, 0.3, 0.12, 8), robe, { position: [0, 0.98, 0] }),
    part(new THREE.IcosahedronGeometry(0.17, 0), PALETTE.skin, { position: [0, 1.2, 0] }),
    part(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 9), PALETTE.hat, { position: [0, 1.3, 0] }),
    part(new THREE.ConeGeometry(0.17, 0.5, 8), PALETTE.hat, { position: [0, 1.56, 0], rotation: [0.12, 0, 0.08] }),
    part(new THREE.BoxGeometry(0.06, 0.95, 0.06), PALETTE.woodDark, { position: [0.36, 0.58, 0.08], rotation: [0, 0, -0.06] }),
  ]);
  g.scale(scale, scale, scale);
  return g;
}

export { prep };

/** The player's sword, worn at the hip. */
export function swordMesh(name: string): THREE.Mesh {
  const blade = merge([
    part(new THREE.BoxGeometry(0.035, 0.85, 0.09), PALETTE.silver, { position: [0, 0.42, 0] }),
    part(new THREE.BoxGeometry(0.05, 0.05, 0.28), PALETTE.iron, { position: [0, 0, 0] }),
    part(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6), PALETTE.woodDark, { position: [0, -0.11, 0] }),
    part(new THREE.IcosahedronGeometry(0.045, 0), PALETTE.target, { position: [0, -0.23, 0] }),
  ]);
  const m = new THREE.Mesh(blade, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0.15, roughness: 0.4 }));
  m.position.set(-0.3, 0.55, -0.18);
  m.rotation.set(0.25, 0, 0.35);
  m.name = name;
  return m;
}
