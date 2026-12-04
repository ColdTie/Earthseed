import * as THREE from 'three';
import { merge } from '../geometry';

/**
 * A jointed low-poly figure. The root sits at the feet and faces +z.
 * Each joint is a Group; meshes hang off them, so poses are just joint rotations.
 * The figure's right side is at -x.
 */
export const JOINTS = [
  'hips', 'chest', 'neck', 'head',
  'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR',
  'hipL', 'kneeL', 'footL', 'hipR', 'kneeR', 'footR',
] as const;
export type JointName = (typeof JOINTS)[number];

/** Body measurements in metres for a figure 1.75 m tall; `scale` resizes the whole thing. */
export interface Proportions {
  scale: number;
  hipHeight: number;
  hipWidth: number;
  thigh: number;
  shin: number;
  waist: number; // hips joint → chest pivot
  chest: number; // chest pivot → shoulders
  shoulderWidth: number;
  upperArm: number;
  forearm: number;
  neck: number;
}

export const ADULT: Proportions = {
  scale: 1,
  hipHeight: 0.92,
  hipWidth: 0.1,
  thigh: 0.41,
  shin: 0.385,
  waist: 0.12,
  chest: 0.4,
  shoulderWidth: 0.2,
  upperArm: 0.29,
  forearm: 0.26,
  neck: 0.06,
};

export interface Rig {
  root: THREE.Group;
  /** Lifts and tilts the whole body (falls, crouches) without moving the root. */
  body: THREE.Group;
  joints: Record<JointName, THREE.Group>;
  p: Proportions;
}

export function buildRig(p: Proportions = ADULT): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const g = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const j = new THREE.Group();
    j.name = name;
    j.position.set(x, y, z);
    parent.add(j);
    return j;
  };
  const hips = g('hips', body, 0, p.hipHeight);
  const chest = g('chest', hips, 0, p.waist);
  const neck = g('neck', chest, 0, p.chest + 0.02);
  const head = g('head', neck, 0, p.neck);
  const shoulderL = g('shoulderL', chest, p.shoulderWidth, p.chest - 0.03);
  const elbowL = g('elbowL', shoulderL, 0, -p.upperArm);
  const handL = g('handL', elbowL, 0, -p.forearm);
  const shoulderR = g('shoulderR', chest, -p.shoulderWidth, p.chest - 0.03);
  const elbowR = g('elbowR', shoulderR, 0, -p.upperArm);
  const handR = g('handR', elbowR, 0, -p.forearm);
  const hipL = g('hipL', hips, p.hipWidth, -0.03);
  const kneeL = g('kneeL', hipL, 0, -p.thigh);
  const footL = g('footL', kneeL, 0, -p.shin);
  const hipR = g('hipR', hips, -p.hipWidth, -0.03);
  const kneeR = g('kneeR', hipR, 0, -p.thigh);
  const footR = g('footR', kneeR, 0, -p.shin);
  root.scale.setScalar(p.scale);
  return {
    root,
    body,
    p,
    joints: { hips, chest, neck, head, shoulderL, elbowL, handL, shoulderR, elbowR, handR, hipL, kneeL, footL, hipR, kneeR, footR },
  };
}

/** Shared matte material for vertex-coloured, flat-shaded parts. */
export const CLOTH = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0 });
/** Metal parts (helmets, blades, buckles). */
export const METAL = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.38, metalness: 0.55 });

/** Merge parts onto a joint as one mesh. */
export function dress(joint: THREE.Object3D, parts: THREE.BufferGeometry[], material: THREE.Material = CLOTH, name?: string): THREE.Mesh | null {
  if (parts.length === 0) return null;
  const mesh = new THREE.Mesh(merge(parts), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (name) mesh.name = name;
  joint.add(mesh);
  return mesh;
}

/** Joint rotations (radians, x/y/z) plus how the whole body is held. */
export interface Pose {
  joints: Partial<Record<JointName, [number, number, number]>>;
  /** Body offset from the feet (crouching, lying). */
  lift?: number;
  /** Body tilt about the figure's own x axis: positive falls backward. */
  tilt?: number;
  /** Body shift backward along the figure's own z (where a fall lands). */
  shift?: number;
}

/** Ease every joint toward a pose. `k` is how quickly (per second); dt is seconds. */
export function blendToward(rig: Rig, pose: Pose, dt: number, k = 12): void {
  const a = 1 - Math.exp(-k * dt);
  for (const name of JOINTS) {
    const target = pose.joints[name] ?? [0, 0, 0];
    const r = rig.joints[name].rotation;
    r.x += (target[0] - r.x) * a;
    r.y += (target[1] - r.y) * a;
    r.z += (target[2] - r.z) * a;
  }
  const b = rig.body;
  b.position.y += ((pose.lift ?? 0) - b.position.y) * a;
  b.position.z += (-(pose.shift ?? 0) - b.position.z) * a;
  b.rotation.x += (-(pose.tilt ?? 0) - b.rotation.x) * a;
}

/** Snap straight to a pose. */
export function setPose(rig: Rig, pose: Pose): void {
  blendToward(rig, pose, 1, 1e6);
}
