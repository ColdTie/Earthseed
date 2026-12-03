/**
 * Rapier world for the arena. Visual only until Milestone 5: it moves rocks
 * and logs in the scene but never changes engine state.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { TUNING } from '../data/tuning';
import type { ArenaDef, PropDef } from '../data/arenas/types';
import { surfaceHeight, type Terrain, type Vec3 } from '../world/layout';

type Rapier = typeof RAPIER_NS;

export interface Pose {
  position: Vec3;
  quaternion: { x: number; y: number; z: number; w: number };
}

export interface ArenaPhysics {
  world: RAPIER_NS.World;
  step(): void;
  stepMany(n: number): void;
  bodyPose(id: string): Pose | null;
  nudge(id: string, impulse: Vec3): boolean;
  isSleeping(id: string): boolean;
  ids(): string[];
  /** Hand a body to the animator (kinematic) or back to physics (dynamic). */
  setAnimated(id: string, animated: boolean): void;
  isAnimated(id: string): boolean;
  /** Place an animated body. */
  setPose(id: string, position: Vec3, quaternion?: { x: number; y: number; z: number; w: number }): void;
  /** Take a body out of the world (burned away). */
  remove(id: string): void;
  /** The bridge burned: its deck and rails are gone. */
  removeBridge(): void;
  hasBridge(): boolean;
}

const P = TUNING.physics3d;

/** Physics shapes for dynamic props; puddles have no body. */
export function propIsDynamic(prop: PropDef): boolean {
  return prop.shape !== 'puddle' && prop.shape !== 'deadTree' && prop.shape !== 'bridge' && prop.shape !== 'grass' && prop.shape !== 'riverStrip';
}

/** Resting height of a prop's centre above the ground. */
export function propCenterHeight(prop: PropDef): number {
  switch (prop.shape) {
    case 'boulder':
    case 'rock':
      return prop.size * 0.8; // squashed spheroid
    case 'log':
      return logRadius(prop);
    case 'barrel':
      return barrelHalfHeight(prop);
    case 'puddle':
    case 'deadTree':
    case 'bridge':
    case 'grass':
    case 'riverStrip':
      return 0;
  }
}

export function logRadius(prop: PropDef): number {
  return Math.max(0.12, prop.size * 0.1);
}

export function barrelHalfHeight(prop: PropDef): number {
  return prop.size * 1.5;
}

export function createPhysics(R: Rapier, arena: ArenaDef, terrain: Terrain): ArenaPhysics {
  const world = new R.World({ x: 0, y: P.gravity, z: 0 });
  world.timestep = P.fixedStep;

  // Ground: a heightfield built from the same grid the renderer draws.
  // Rapier wants (rows+1)×(cols+1) heights in column-major order, rows along Z.
  const { cols, rows } = terrain;
  const hf = new Float32Array((cols + 1) * (rows + 1));
  for (let i = 0; i <= cols; i++) {
    for (let j = 0; j <= rows; j++) {
      hf[i * (rows + 1) + j] = terrain.heights[j * (cols + 1) + i] ?? 0;
    }
  }
  const ground = world.createRigidBody(R.RigidBodyDesc.fixed());
  world.createCollider(
    R.ColliderDesc.heightfield(rows, cols, hf, { x: arena.tile.width, y: 1, z: arena.tile.depth })
      .setFriction(P.friction)
      .setRestitution(P.restitution),
    ground,
  );

  // Bridge deck and rails.
  const b = arena.bridge;
  const deckBody = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(b.center.x, b.deckHeight - 0.06, b.center.y));
  world.createCollider(R.ColliderDesc.cuboid(b.length / 2, 0.06, b.width / 2).setFriction(P.friction), deckBody);
  for (const side of [-1, 1]) {
    world.createCollider(
      R.ColliderDesc.cuboid(b.length / 2, 0.3, 0.05).setTranslation(0, 0.36, side * (b.width / 2 - 0.05)),
      deckBody,
    );
  }

  // Houses as solid blocks.
  for (const h of arena.houses) {
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed()
        .setTranslation(h.position.x, h.height / 2, h.position.y)
        .setRotation(yawQuat(-h.rotation)),
    );
    world.createCollider(R.ColliderDesc.cuboid(h.width / 2, h.height / 2 + 0.6, h.depth / 2), body);
  }

  // Dynamic props.
  const bodies = new Map<string, RAPIER_NS.RigidBody>();
  for (const prop of arena.props) {
    if (!propIsDynamic(prop)) continue;
    const y = surfaceHeight(arena, terrain, prop.position) + propCenterHeight(prop) + P.dropHeight;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(prop.position.x, y, prop.position.y)
      .setRotation(yawQuat(-(prop.rotation ?? 0)))
      .setLinearDamping(P.linearDamping)
      .setAngularDamping(P.angularDamping)
      .setCanSleep(true);
    const body = world.createRigidBody(desc);
    const collider = colliderFor(R, prop).setMass(prop.mass).setFriction(P.friction).setRestitution(P.restitution);
    world.createCollider(collider, body);
    bodies.set(prop.id, body);
  }

  const animated = new Set<string>();
  let bridgeBody: RAPIER_NS.RigidBody | null = deckBody;

  return {
    world,
    setAnimated: (id, on) => {
      const body = bodies.get(id);
      if (!body) return;
      if (on) {
        body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
        animated.add(id);
      } else {
        body.setBodyType(R.RigidBodyType.Dynamic, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        animated.delete(id);
      }
    },
    isAnimated: (id) => animated.has(id),
    setPose: (id, p, q) => {
      const body = bodies.get(id);
      if (!body) return;
      if (animated.has(id)) {
        body.setNextKinematicTranslation(p);
        if (q) body.setNextKinematicRotation(q);
      } else {
        body.setTranslation(p, true);
        if (q) body.setRotation(q, true);
      }
    },
    remove: (id) => {
      const body = bodies.get(id);
      if (!body) return;
      world.removeRigidBody(body);
      bodies.delete(id);
      animated.delete(id);
    },
    removeBridge: () => {
      if (bridgeBody) world.removeRigidBody(bridgeBody);
      bridgeBody = null;
      for (const body of bodies.values()) body.wakeUp();
    },
    hasBridge: () => bridgeBody !== null,
    step: () => world.step(),
    stepMany: (n: number) => {
      for (let k = 0; k < n; k++) world.step();
    },
    bodyPose: (id) => {
      const body = bodies.get(id);
      if (!body) return null;
      const t = body.translation();
      const r = body.rotation();
      return { position: { x: t.x, y: t.y, z: t.z }, quaternion: { x: r.x, y: r.y, z: r.z, w: r.w } };
    },
    nudge: (id, impulse) => {
      const body = bodies.get(id);
      if (!body) return false;
      body.applyImpulse(impulse, true);
      return true;
    },
    isSleeping: (id) => bodies.get(id)?.isSleeping() ?? true,
    ids: () => [...bodies.keys()],
  };
}

function colliderFor(R: Rapier, prop: PropDef): RAPIER_NS.ColliderDesc {
  switch (prop.shape) {
    case 'boulder':
    case 'rock':
      // A squashed rock rests instead of rolling forever.
      return R.ColliderDesc.roundCuboid(prop.size * 0.75, prop.size * 0.55, prop.size * 0.7, prop.size * 0.25);
    case 'log':
      // Capsule along local X.
      return R.ColliderDesc.capsule(prop.size / 2 - logRadius(prop), logRadius(prop)).setRotation({
        x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2,
      });
    case 'barrel':
      return R.ColliderDesc.cylinder(barrelHalfHeight(prop), prop.size);
    case 'puddle':
    case 'deadTree':
    case 'bridge':
    case 'grass':
    case 'riverStrip':
      return R.ColliderDesc.ball(0.01);
  }
}

/** Quaternion for a rotation about +Y. */
export function yawQuat(angle: number): { x: number; y: number; z: number; w: number } {
  return { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) };
}
