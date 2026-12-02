import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import type { ArenaDef } from '../data/arenas/types';
import type { Encounter } from '../engine/types';
import type { WorldChange } from '../world/changes';
import { isInRiver, type Terrain } from '../world/layout';
import type { ArenaView } from './scene';

const MAX_FLAMES = 90;
const MAX_DROPS = 24;

/** Fire, ice, splashes, Soaked droplets and hot jewelry. Reads state only. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly flames: THREE.InstancedMesh;
  private readonly drops: THREE.InstancedMesh;
  private readonly splashes: { mesh: THREE.Mesh; t: number }[] = [];
  private readonly ice = new THREE.MeshStandardMaterial({ color: PALETTE.ice, flatShading: true, roughness: 0.15, metalness: 0.05 });
  private readonly normal = new Map<string, THREE.Material | THREE.Material[]>();
  private readonly box = new THREE.Box3();
  private readonly m = new THREE.Matrix4();
  private readonly flameA = new THREE.Color(PALETTE.flame);
  private readonly flameB = new THREE.Color(PALETTE.flameCore);

  constructor(private readonly arena: ArenaDef, private readonly terrain: Terrain, private readonly view: ArenaView) {
    const cone = new THREE.ConeGeometry(0.17, 0.65, 5);
    cone.translate(0, 0.32, 0);
    this.flames = new THREE.InstancedMesh(
      cone,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      MAX_FLAMES,
    );
    this.flames.count = 0;
    this.flames.frustumCulled = false;
    this.drops = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.035, 5, 4),
      new THREE.MeshBasicMaterial({ color: PALETTE.water }),
      MAX_DROPS,
    );
    this.drops.count = 0;
    this.drops.frustumCulled = false;
    this.group.add(this.flames, this.drops);
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 0.32, 24),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.group.add(ring);
      this.splashes.push({ mesh: ring, t: 1 });
    }
  }

  /** One-off effects for things that just happened. */
  trigger(changes: WorldChange[], state: Encounter): void {
    for (const c of changes) {
      if (c.type !== 'slide' || !c.plunged) continue;
      // Splash where the slide first meets the water.
      let at = c.to;
      for (let k = 0; k <= 40; k++) {
        const p = { x: c.from.x + ((c.to.x - c.from.x) * k) / 40, y: c.from.y + ((c.to.y - c.from.y) * k) / 40 };
        if (isInRiver(this.arena, p)) {
          at = p;
          break;
        }
      }
      const slot = this.splashes.find((s) => s.t >= 1) ?? this.splashes[0]!;
      slot.t = 0;
      slot.mesh.position.set(at.x, this.arena.river.waterLevel + 0.02, at.y);
      slot.mesh.visible = true;
    }
    void state;
  }

  update(state: Encounter, time: number, dt: number): void {
    // Flames on everything burning.
    let n = 0;
    for (const o of state.objects) {
      if (!o.burning || o.destroyed) continue;
      const mesh = this.view.allProps.get(o.id);
      if (!mesh || !mesh.visible) continue;
      this.box.setFromObject(mesh);
      const count = Math.min(16, Math.max(4, Math.round((this.box.max.x - this.box.min.x + this.box.max.z - this.box.min.z) * 2.2)));
      for (let k = 0; k < count && n < MAX_FLAMES; k++) {
        const fx = hash(o.id, k, 1);
        const fz = hash(o.id, k, 2);
        const x = this.box.min.x + (this.box.max.x - this.box.min.x) * (0.15 + 0.7 * fx);
        const z = this.box.min.z + (this.box.max.z - this.box.min.z) * (0.15 + 0.7 * fz);
        const y = this.box.min.y + (this.box.max.y - this.box.min.y) * (0.35 + 0.4 * hash(o.id, k, 3));
        const flick = 0.75 + 0.35 * Math.sin(time * (9 + k) + k * 1.7);
        const s = (0.8 + hash(o.id, k, 4) * 0.8) * flick;
        this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(s, s * (1.2 + 0.3 * flick), s));
        this.flames.setMatrixAt(n, this.m);
        this.flames.setColorAt(n, k % 3 === 0 ? this.flameB : this.flameA);
        n++;
      }
    }
    this.flames.count = n;
    this.flames.instanceMatrix.needsUpdate = true;
    if (this.flames.instanceColor) this.flames.instanceColor.needsUpdate = true;

    // Frozen water turns to ice.
    for (const o of state.objects) {
      if (o.kind !== 'water' || o.wornBy) continue;
      const mesh = this.view.allProps.get(o.id);
      if (!mesh) continue;
      const frozen = o.temperature < 0;
      const isPuddle = this.arena.props.find((p) => p.id === o.id)?.shape === 'puddle';
      if (!isPuddle) continue;
      if (frozen && mesh.material !== this.ice) {
        this.normal.set(o.id, mesh.material);
        mesh.material = this.ice;
      } else if (!frozen && mesh.material === this.ice) {
        mesh.material = this.normal.get(o.id) ?? mesh.material;
      }
    }

    // Hot or icy jewelry glows.
    for (const o of state.objects) {
      if (!o.wornBy) continue;
      const mesh = this.view.allProps.get(o.id);
      const mat = mesh?.material as THREE.MeshStandardMaterial | undefined;
      if (!mat || !('emissive' in mat)) continue;
      const hot = Math.min(1, Math.max(0, (o.temperature - 60) / 250));
      const cold = Math.min(1, Math.max(0, (0 - o.temperature) / 40));
      mat.emissive.set(hot > 0 ? PALETTE.flame : PALETTE.ice);
      mat.emissiveIntensity = hot > 0 ? hot * 2.5 : cold * 1.5;
    }

    // Splash rings expand and fade.
    for (const s of this.splashes) {
      if (s.t >= 1) continue;
      s.t = Math.min(1, s.t + dt / 0.9);
      const k = 1 + s.t * 4;
      s.mesh.scale.set(k, k, k);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - s.t);
      if (s.t >= 1) s.mesh.visible = false;
    }

    // Soaked mages drip.
    let d = 0;
    for (const c of state.casters) {
      if (c.soakedTurns <= 0 || c.knockedOut) continue;
      const mage = this.view.mages.get(c.id);
      if (!mage) continue;
      for (let k = 0; k < 8 && d < MAX_DROPS; k++) {
        const phase = (time * 0.9 + k / 8) % 1;
        const ang = k * 2.4;
        this.m.makeTranslation(mage.position.x + Math.cos(ang) * 0.28, mage.position.y + 1.3 - phase * 1.2, mage.position.z + Math.sin(ang) * 0.28);
        this.drops.setMatrixAt(d++, this.m);
      }
    }
    this.drops.count = d;
    this.drops.instanceMatrix.needsUpdate = true;
  }
}

/** Deterministic 0..1 noise per object and index. */
function hash(id: string, k: number, salt: number): number {
  let h = 2166136261 ^ (k * 374761393) ^ (salt * 668265263);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}
