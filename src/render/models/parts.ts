import * as THREE from 'three';
import { part } from '../geometry';

type V3 = [number, number, number];

/** A tapered tube hanging down from the joint: top at y=0, bottom at y=-len. */
export function limb(rTop: number, rBot: number, len: number, color: string, opts: { y?: number; z?: number; x?: number; depth?: number; segs?: number } = {}): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, opts.segs ?? 8);
  return part(g, color, { position: [opts.x ?? 0, (opts.y ?? 0) - len / 2, opts.z ?? 0], scale: [1, 1, opts.depth ?? 1] });
}

/** A tapered tube standing up from the joint: bottom at y=0. */
export function trunk(rBot: number, rTop: number, len: number, color: string, opts: { y?: number; z?: number; depth?: number; segs?: number; open?: boolean } = {}): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, opts.segs ?? 9, 1, opts.open ?? false);
  return part(g, color, { position: [0, (opts.y ?? 0) + len / 2, opts.z ?? 0], scale: [1, 1, opts.depth ?? 1] });
}

export function ball(r: number, color: string, at: V3, scale: V3 = [1, 1, 1], detail = 0): THREE.BufferGeometry {
  return part(new THREE.IcosahedronGeometry(r, detail), color, { position: at, scale });
}

export function box(w: number, h: number, d: number, color: string, at: V3, rot: V3 = [0, 0, 0]): THREE.BufferGeometry {
  return part(new THREE.BoxGeometry(w, h, d), color, { position: at, rotation: rot });
}

export function cone(r: number, h: number, color: string, at: V3, rot: V3 = [0, 0, 0], segs = 5, scale: V3 = [1, 1, 1]): THREE.BufferGeometry {
  return part(new THREE.ConeGeometry(r, h, segs), color, { position: at, rotation: rot, scale });
}

export interface FaceOpts {
  skin: string;
  eye: string;
  brow: string;
  lip?: string;
  /** Pointed half-elf ears. */
  elfEars?: boolean;
  /** Head size factor. */
  size?: number;
  jaw?: number;
}

/** A head centred 0.12 m above the head joint: skull, jaw, nose, eyes, brows and ears. */
export function face(o: FaceOpts): THREE.BufferGeometry[] {
  const k = o.size ?? 1;
  const cy = 0.12 * k;
  const parts: THREE.BufferGeometry[] = [
    ball(0.105 * k, o.skin, [0, cy, 0], [1, 1.12, 1.04], 1),
    // Jaw and chin: a narrower block under the skull.
    ball(0.075 * k, o.skin, [0, cy - 0.055 * k, 0.025 * k], [1.05 * (o.jaw ?? 1), 0.8, 1.0], 1),
    // Nose.
    cone(0.016 * k, 0.045 * k, o.skin, [0, cy - 0.01 * k, 0.108 * k], [Math.PI / 2 + 0.35, 0, 0], 4),
    // Eyes.
    box(0.019 * k, 0.013 * k, 0.008, '#f4efe6', [0.037 * k, cy + 0.01 * k, 0.1 * k]),
    box(0.019 * k, 0.013 * k, 0.008, '#f4efe6', [-0.037 * k, cy + 0.01 * k, 0.1 * k]),
    box(0.011 * k, 0.013 * k, 0.008, o.eye, [0.035 * k, cy + 0.01 * k, 0.103 * k]),
    box(0.011 * k, 0.013 * k, 0.008, o.eye, [-0.035 * k, cy + 0.01 * k, 0.103 * k]),
    // Brows.
    box(0.034 * k, 0.008 * k, 0.01, o.brow, [0.038 * k, cy + 0.034 * k, 0.1 * k], [0, 0, -0.14]),
    box(0.034 * k, 0.008 * k, 0.01, o.brow, [-0.038 * k, cy + 0.034 * k, 0.1 * k], [0, 0, 0.14]),
  ];
  if (o.lip) parts.push(box(0.04 * k, 0.009 * k, 0.01, o.lip, [0, cy - 0.06 * k, 0.098 * k]));
  for (const s of [1, -1]) {
    if (o.elfEars) {
      // Swept back and up to a point: the half-elf tell.
      parts.push(cone(0.024 * k, 0.11 * k, o.skin, [s * 0.108 * k, cy + 0.03 * k, -0.01 * k], [-0.55, 0, -s * 1.05], 4, [1, 1, 0.45]));
    } else {
      parts.push(ball(0.024 * k, o.skin, [s * 0.103 * k, cy, -0.005 * k], [0.5, 1, 0.8]));
    }
  }
  return parts;
}

/** A simple hand: palm block and thumb, hanging below the wrist joint. */
export function hand(skin: string, side: 1 | -1, size = 1): THREE.BufferGeometry[] {
  return [
    ball(0.042 * size, skin, [0, -0.045 * size, 0.005], [0.8, 1.1, 0.55]),
    ball(0.018 * size, skin, [side * 0.03 * size, -0.03 * size, 0.022], [1, 1.4, 1]),
  ];
}

/** A boot: shaft around the ankle and a foot pointing +z. */
export function boot(color: string, sole: string, size = 1): THREE.BufferGeometry[] {
  return [
    limb(0.058 * size, 0.062 * size, 0.1 * size, color, { y: 0.06 * size }),
    box(0.105 * size, 0.075 * size, 0.24 * size, color, [0, -0.045 * size, 0.055 * size]),
    box(0.11 * size, 0.022 * size, 0.25 * size, sole, [0, -0.085 * size, 0.055 * size]),
  ];
}
