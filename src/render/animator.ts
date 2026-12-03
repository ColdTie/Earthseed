import * as THREE from 'three';
import { TUNING } from '../data/tuning';
import type { ArenaDef } from '../data/arenas/types';
import type { Encounter, Vec2 } from '../engine/types';
import { isInRiver, isOnTile, surfaceHeight, type Terrain } from '../world/layout';
import { diffWorld, type WorldChange } from '../world/changes';
import { throwArc } from '../world/trajectory';
import { propCenterHeight, type ArenaPhysics } from '../physics/world';
import type { ArenaView } from './scene';

interface Anim {
  t: number;
  duration: number;
  step(k: number): void; // k in [0, 1]
  done?(): void;
}

const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * Plays what changed between engine states: flights, lifts, slides, topples and
 * things burning away. Reads state only; physics just carries the motion.
 */
export class Animator {
  private prev: Encounter | null = null;
  private seen: Encounter | null = null;
  private anims: Anim[] = [];
  /** Where each mage is drawn (eases toward the engine position). */
  private magePos = new Map<string, { x: number; y: number; drop: number }>();
  /** Changes waiting for the effects layer (splashes, ward flashes). */
  readonly pending: WorldChange[] = [];

  constructor(
    private readonly arena: ArenaDef,
    private readonly terrain: Terrain,
    private readonly view: ArenaView,
    private readonly physics: ArenaPhysics,
  ) {}

  private ground(p: Vec2): number {
    return isOnTile(this.arena, p) ? surfaceHeight(this.arena, this.terrain, p) : 0;
  }

  private propDef(id: string) {
    return this.arena.props.find((p) => p.id === id);
  }

  /** Forget what was seen (debug repositioning, restarts). */
  reset(): void {
    this.prev = null;
    this.anims = [];
  }

  get busy(): boolean {
    return this.anims.length > 0;
  }

  update(state: Encounter, dt: number): void {
    if (!this.prev) {
      this.prev = structuredClone(state);
      this.seen = state;
      for (const c of state.casters) this.magePos.set(c.id, { x: c.position.x, y: c.position.y, drop: 0 });
    } else if (state !== this.seen) {
      // A restart rebuilds everything from scratch.
      if (state.round < this.prev.round || state.log.length < this.prev.log.length) {
        this.prev = null;
        this.anims = [];
        this.update(state, dt);
        return;
      }
      for (const c of diffWorld(this.prev, state)) this.start(c, state);
      this.prev = structuredClone(state);
      this.seen = state;
    }
    for (const a of this.anims) {
      a.t = Math.min(a.duration, a.t + dt);
      a.step(a.t / a.duration);
    }
    for (const a of this.anims.filter((x) => x.t >= x.duration)) a.done?.();
    this.anims = this.anims.filter((x) => x.t < x.duration);
    this.placeMages(state);
  }

  private start(c: WorldChange, state: Encounter): void {
    this.pending.push(c);
    const A = TUNING.ui;
    switch (c.type) {
      case 'throw': {
        const def = this.propDef(c.id);
        if (!def || !this.physics.ids().includes(c.id)) break;
        const lift = propCenterHeight(def);
        const from = this.physics.bodyPose(c.id)?.position ?? { x: c.from.x, y: this.ground(c.from) + lift, z: c.from.y };
        const victim = state.casters.find((m) => m.position.x === c.to.x && m.position.y === c.to.y);
        const to = { x: c.to.x, y: this.ground(c.to) + (victim ? 0.9 : lift), z: c.to.y };
        const arc = throwArc(from, to, 18);
        this.physics.setAnimated(c.id, true);
        this.anims.push({
          t: 0,
          duration: A.animThrow,
          step: (k) => {
            const i = Math.min(arc.length - 1, k * (arc.length - 1));
            const a = arc[Math.floor(i)]!;
            const b = arc[Math.min(arc.length - 1, Math.floor(i) + 1)]!;
            const f = i - Math.floor(i);
            this.physics.setPose(c.id, { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
          },
          done: () => this.physics.setAnimated(c.id, false),
        });
        break;
      }
      case 'fling': {
        const o = state.objects.find((x) => x.id === c.id);
        const def = this.propDef(c.id);
        if (!o || !def) break;
        const nearest = [...state.casters].sort((a, b) => dist(a.position, o.position) - dist(b.position, o.position))[0];
        const dir = nearest ? norm(o.position.x - nearest.position.x, o.position.y - nearest.position.y) : { x: 1, y: 0 };
        const v = Math.min(c.speed, 25);
        this.physics.setAnimated(c.id, false);
        this.physics.nudge(c.id, { x: dir.x * v * o.mass * 0.7, y: v * o.mass * 0.45, z: dir.y * v * o.mass * 0.7 });
        break;
      }
      case 'lift': {
        const def = this.propDef(c.id);
        const pose = this.physics.bodyPose(c.id);
        if (!def || !pose) break;
        const o = state.objects.find((x) => x.id === c.id)!;
        const y0 = pose.position.y;
        const y1 = this.ground(o.position) + propCenterHeight(def) + c.height;
        const start = { ...pose.position };
        // Carried over a mage or a spot: it rises and drifts across.
        const end = c.to ? { x: c.to.x, z: c.to.y } : { x: start.x, z: start.z };
        this.physics.setAnimated(c.id, true);
        this.anims.push({
          t: 0,
          duration: c.to ? A.animLift * 1.8 : A.animLift,
          step: (k) => {
            const e = ease(k);
            this.physics.setPose(c.id, { x: start.x + (end.x - start.x) * e, y: y0 + (y1 - y0) * e, z: start.z + (end.z - start.z) * e }, { x: 0, y: 0, z: 0, w: 1 });
          },
        });
        break;
      }
      case 'drop':
        this.physics.setAnimated(c.id, false);
        break;
      case 'slide': {
        const from = this.magePos.get(c.id) ?? { x: c.from.x, y: c.from.y, drop: 0 };
        const start = { x: from.x, y: from.y };
        const offTile = !isOnTile(this.arena, c.to);
        const mesh = this.view.mages.get(c.id);
        if (c.walked && mesh) mesh.rotation.y = Math.atan2(c.to.x - start.x, c.to.y - start.y);
        const walkTime = Math.hypot(c.to.x - start.x, c.to.y - start.y) / A.walkSpeed;
        this.anims.push({
          t: 0,
          duration: c.walked ? Math.max(0.2, walkTime) : c.plunged ? A.animSlide * 1.8 : A.animSlide,
          step: (k) => {
            const e = ease(k);
            const p = { x: start.x + (c.to.x - start.x) * e, y: start.y + (c.to.y - start.y) * e };
            // Dunked mages dip into the water on the way across.
            const dip = c.plunged && isInRiver(this.arena, p) ? 0.55 : 0;
            const fall = offTile && !isOnTile(this.arena, p) ? (k - 0.5) * 2 * 6 : 0;
            this.magePos.set(c.id, { x: p.x, y: p.y, drop: Math.max(dip, fall) });
          },
        });
        break;
      }
      case 'topple': {
        const mesh = this.view.allProps.get(c.id);
        if (!mesh) break;
        const dir = norm(c.to.x - c.base.x, c.to.y - c.base.y);
        const axis = new THREE.Vector3(dir.y, 0, -dir.x).normalize();
        const q0 = mesh.quaternion.clone();
        this.anims.push({
          t: 0,
          duration: A.animTopple,
          step: (k) => {
            const angle = (Math.PI / 2) * k * k; // accelerates as it falls
            mesh.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(q0));
          },
        });
        break;
      }
      case 'destroy': {
        // Burned-out grass stays as ash (drawn by the world layer).
        if (this.propDef(c.id)?.shape === 'grass') break;
        const mesh = this.view.allProps.get(c.id);
        if (c.id === this.arena.props.find((p) => p.shape === 'bridge')?.id) this.physics.removeBridge();
        if (!mesh) break;
        const s0 = mesh.scale.clone();
        this.anims.push({
          t: 0,
          duration: A.animBurnAway,
          step: (k) => mesh.scale.set(s0.x, s0.y * (1 - k * 0.9), s0.z),
          done: () => {
            mesh.visible = false;
            this.physics.remove(c.id);
          },
        });
        break;
      }
      default:
        break;
    }
  }

  /** Draw mages where the animation has them; knocked-out mages lie down. */
  private placeMages(state: Encounter): void {
    for (const c of state.casters) {
      const m = this.view.mages.get(c.id);
      if (!m) continue;
      const shown = this.magePos.get(c.id) ?? { x: c.position.x, y: c.position.y, drop: 0 };
      const sliding = this.anims.length > 0;
      if (!sliding) this.magePos.set(c.id, { x: c.position.x, y: c.position.y, drop: 0 });
      const p = sliding ? shown : { x: c.position.x, y: c.position.y, drop: 0 };
      const onTile = isOnTile(this.arena, p);
      m.position.set(p.x, (onTile ? this.ground(p) : 0) - p.drop, p.y);
      m.visible = onTile || sliding;
      m.rotation.z = c.knockedOut === 'collapse' ? Math.PI / 2.2 : 0;
    }
  }
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function norm(x: number, y: number): Vec2 {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}
