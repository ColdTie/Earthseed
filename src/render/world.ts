import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import type { ArenaDef } from '../data/arenas/types';
import type { Cloud, Encounter, Vec2 } from '../engine/types';
import { surfaceHeight, isOnTile, type Terrain } from '../world/layout';
import { villagerGeometry } from './models/actors';
import type { ArenaView } from './scene';

const PUFFS = 6; // spheres per cloud
const MAX_CLOUDS = 48;

const CLOUD_LOOK: Record<Cloud['kind'], { color: string; opacity: number }> = {
  smoke: { color: PALETTE.smoke, opacity: 0.5 },
  steam: { color: PALETTE.steam, opacity: 0.55 },
  fog: { color: PALETTE.fog, opacity: 0.6 },
};

/**
 * The world's own reactions, drawn from engine state: dry grass and ash, river ice
 * and lifted water, drifting clouds, fleeing villagers. Reads state only.
 */
const FORECAST_RINGS = 4;

export class WorldFx {
  readonly group = new THREE.Group();
  private readonly clouds = new Map<Cloud['kind'], THREE.InstancedMesh>();
  private readonly cloudPos = new Map<string, { x: number; y: number; r: number }>();
  private readonly villagers = new Map<string, THREE.Mesh>();
  private readonly forecast: THREE.Mesh[] = [];
  private readonly villagerPos = new Map<string, Vec2>();
  private readonly marker: THREE.Mesh;
  private readonly grassMat = {
    dry: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }),
    ash: new THREE.MeshStandardMaterial({ color: PALETTE.ash, flatShading: true, roughness: 1 }),
  };
  private readonly riverMat = {
    water: new THREE.MeshStandardMaterial({ color: PALETTE.water, transparent: true, opacity: 0.16, roughness: 0.2, depthWrite: false }),
    ice: new THREE.MeshStandardMaterial({ color: PALETTE.ice, transparent: true, opacity: 0.92, roughness: 0.15, flatShading: true }),
    lifted: new THREE.MeshStandardMaterial({ color: PALETTE.water, transparent: true, opacity: 0.75, roughness: 0.1 }),
  };
  private readonly m = new THREE.Matrix4();

  constructor(private readonly arena: ArenaDef, private readonly terrain: Terrain, private readonly view: ArenaView, state: Encounter) {
    const sphere = new THREE.IcosahedronGeometry(1, 1);
    for (const kind of ['smoke', 'steam', 'fog'] as const) {
      const look = CLOUD_LOOK[kind];
      const mesh = new THREE.InstancedMesh(
        sphere,
        new THREE.MeshStandardMaterial({ color: look.color, transparent: true, opacity: look.opacity, depthWrite: false, roughness: 1, flatShading: true }),
        MAX_CLOUDS * PUFFS,
      );
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      this.clouds.set(kind, mesh);
      this.group.add(mesh);
    }
    const vg = villagerGeometry();
    const vm = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 });
    for (const v of state.villagers) {
      const mesh = new THREE.Mesh(vg, vm);
      mesh.castShadow = true;
      mesh.name = v.id;
      this.villagers.set(v.id, mesh);
      this.group.add(mesh);
    }
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.5, 28),
      new THREE.MeshBasicMaterial({ color: PALETTE.target, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.group.add(this.marker);
    const ringGeo = new THREE.RingGeometry(0.9, 1, 48);
    for (let k = 0; k < FORECAST_RINGS; k++) {
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: PALETTE.danger, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      ring.renderOrder = 3;
      this.forecast.push(ring);
      this.group.add(ring);
    }
    for (const p of arena.props) {
      const mesh = view.allProps.get(p.id);
      if (!mesh) continue;
      if (p.shape === 'grass') mesh.material = this.grassMat.dry;
      if (p.shape === 'riverStrip') {
        mesh.material = this.riverMat.water;
        mesh.renderOrder = 1;
      }
    }
  }

  private ground(p: Vec2): number {
    return isOnTile(this.arena, p) ? surfaceHeight(this.arena, this.terrain, p) : 0;
  }

  /** Pulsing rings where the crisis will strike next round (know before you cast). */
  showForecast(areas: readonly { at: Vec2; radius: number }[], time: number): void {
    const pulse = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(time * Math.PI * 2 * 0.7));
    this.forecast.forEach((ring, k) => {
      const a = areas[k];
      ring.visible = !!a;
      if (!a) return;
      ring.position.set(a.at.x, this.ground(a.at) + 0.08, a.at.y);
      ring.scale.set(a.radius, a.radius, a.radius);
      (ring.material as THREE.MeshBasicMaterial).opacity = pulse;
    });
  }

  /** Show where a spell aimed at a spot will land (null hides it). */
  showSpot(p: Vec2 | null): void {
    this.marker.visible = !!p;
    if (p) this.marker.position.set(p.x, this.ground(p) + 0.06, p.y);
  }

  update(state: Encounter, time: number, dt: number): void {
    const follow = 1 - Math.exp(-dt * 4);

    // Grass: dry, then ash once it has burned.
    for (const o of state.objects) {
      if (o.kind !== 'grass') continue;
      const mesh = this.view.allProps.get(o.id);
      if (!mesh) continue;
      mesh.material = o.destroyed ? this.grassMat.ash : this.grassMat.dry;
      mesh.scale.y = o.destroyed ? 0.2 : 1;
    }

    // River strips: a faint sheen, ice when frozen, a hanging slab of water when lifted.
    for (const o of state.objects) {
      if (!o.river) continue;
      const mesh = this.view.allProps.get(o.id);
      if (!mesh) continue;
      const lifted = o.height > 0;
      mesh.material = lifted ? this.riverMat.lifted : o.temperature < 0 ? this.riverMat.ice : this.riverMat.water;
      const y = lifted ? this.ground(o.position) + o.height + 0.2 * Math.sin(time * 2) : this.arena.river.waterLevel + 0.03;
      const target = new THREE.Vector3(o.position.x, y, o.position.y);
      mesh.position.lerp(target, lifted ? follow : 1);
      mesh.scale.set(lifted ? 0.55 : 1, lifted ? 6 : 1, lifted ? 0.8 : 1);
    }
    // Lifted puddles hang in the air too.
    for (const o of state.objects) {
      if (o.kind !== 'water' || o.river || o.wornBy) continue;
      const def = this.arena.props.find((p) => p.id === o.id);
      if (def?.shape !== 'puddle') continue;
      const mesh = this.view.allProps.get(o.id);
      if (!mesh) continue;
      const y = o.height > 0 ? this.ground(o.position) + o.height : this.ground(o.position) + 0.03;
      mesh.position.lerp(new THREE.Vector3(o.position.x, y, o.position.y), follow);
    }

    // Clouds: a few puffs each, easing toward where the engine has them.
    const counts = new Map<Cloud['kind'], number>([['smoke', 0], ['steam', 0], ['fog', 0]]);
    const live = new Set(state.clouds.map((c) => c.id));
    for (const id of [...this.cloudPos.keys()]) if (!live.has(id)) this.cloudPos.delete(id);
    for (const c of state.clouds) {
      const shown = this.cloudPos.get(c.id) ?? { x: c.position.x, y: c.position.y, r: 0.2 };
      shown.x += (c.position.x - shown.x) * follow;
      shown.y += (c.position.y - shown.y) * follow;
      shown.r += (c.radius - shown.r) * follow;
      this.cloudPos.set(c.id, shown);
      const mesh = this.clouds.get(c.kind)!;
      const base = this.ground({ x: shown.x, y: shown.y });
      for (let k = 0; k < PUFFS; k++) {
        const n = counts.get(c.kind)!;
        if (n >= MAX_CLOUDS * PUFFS) break;
        const a = hash(c.id, k, 1) * Math.PI * 2 + time * 0.15;
        const d = hash(c.id, k, 2) * shown.r * 0.55;
        const s = shown.r * (0.45 + hash(c.id, k, 3) * 0.3) * (1 + 0.04 * Math.sin(time * 1.3 + k));
        const lift = c.kind === 'smoke' ? 1.2 : c.kind === 'steam' ? 0.9 : 0.5;
        this.m.compose(
          new THREE.Vector3(shown.x + Math.cos(a) * d, base + lift + s * 0.5 + hash(c.id, k, 4) * 0.5, shown.y + Math.sin(a) * d),
          new THREE.Quaternion(),
          new THREE.Vector3(s, s * 0.75, s),
        );
        mesh.setMatrixAt(n, this.m);
        counts.set(c.kind, n + 1);
      }
    }
    for (const [kind, mesh] of this.clouds) {
      mesh.count = counts.get(kind)!;
      mesh.instanceMatrix.needsUpdate = true;
    }

    // Villagers walk to where the engine has them; the lost flee off the board.
    for (const v of state.villagers) {
      const mesh = this.villagers.get(v.id);
      if (!mesh) continue;
      const shown = this.villagerPos.get(v.id) ?? { ...v.position };
      const step = Math.min(1, dt * 1.6 / Math.max(0.01, Math.hypot(v.position.x - shown.x, v.position.y - shown.y)));
      const nx = shown.x + (v.position.x - shown.x) * step;
      const ny = shown.y + (v.position.y - shown.y) * step;
      if (Math.hypot(nx - shown.x, ny - shown.y) > 1e-4) mesh.rotation.y = Math.atan2(nx - shown.x, ny - shown.y);
      shown.x = nx;
      shown.y = ny;
      this.villagerPos.set(v.id, shown);
      const walking = Math.hypot(v.position.x - shown.x, v.position.y - shown.y) > 0.02;
      mesh.position.set(shown.x, this.ground(shown) + (walking ? Math.abs(Math.sin(time * 9)) * 0.06 : 0), shown.y);
      mesh.visible = v.status !== 'lost';
    }

    // Mages who fled are gone from the field.
    for (const c of state.casters) {
      const mesh = this.view.mages.get(c.id);
      if (mesh && c.knockedOut === 'fled') mesh.visible = false;
    }
  }

  /** Forget smoothing (restarts). */
  reset(): void {
    this.cloudPos.clear();
    this.villagerPos.clear();
  }
}

/** Deterministic 0..1 noise per id and index. */
function hash(id: string, k: number, salt: number): number {
  let h = 2166136261 ^ (k * 374761393) ^ (salt * 668265263);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}
