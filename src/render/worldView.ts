import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import { TUNING } from '../data/tuning';
import type { ArenaDef } from '../data/arenas/types';
import type { Cloud, Encounter, Vec2, WorldObject } from '../engine/types';
import { heightAt, isOnTile, surfaceHeight, type Terrain } from '../world/layout';
import { merge, part } from './geometry';
import { villagerGeometry } from './models/actors';
import { materials } from './materials';
import type { ArenaView } from './scene';

const W = TUNING.world;

/**
 * The reacting world, drawn: grass patches, houses as targets, river strips as ice or
 * walls of water, clouds that drift, hot plates, the wind vane and the aim marker.
 * Reads engine state only; every rule lives in the engine.
 */
export class WorldView {
  readonly group = new THREE.Group();
  private readonly strips = new Map<string, { ice: THREE.Mesh; wall: THREE.Mesh; pick: THREE.Mesh; still: THREE.Mesh }>();
  private readonly clouds = new Map<string, THREE.Group>();
  private readonly hot = new Map<string, THREE.Material | THREE.Material[]>();
  private readonly hotMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, emissive: PALETTE.flame, emissiveIntensity: 1.2 });
  private readonly vane: THREE.Group;
  private readonly aim: THREE.Mesh;
  private readonly villagers = new Map<string, THREE.Mesh>();
  private readonly pineIndex = new Map<string, number>();
  private readonly withered = new Set<string>();
  private readonly witheredMaterial = new THREE.MeshStandardMaterial({ color: PALETTE.withered, flatShading: true, roughness: 0.95 });
  private readonly puff = new THREE.IcosahedronGeometry(1, 1);
  private readonly cloudMaterials: Record<Cloud['kind'], THREE.MeshStandardMaterial> = {
    fog: new THREE.MeshStandardMaterial({ color: PALETTE.fog, flatShading: true, transparent: true, opacity: 0.5, roughness: 1, depthWrite: false }),
    steam: new THREE.MeshStandardMaterial({ color: PALETTE.steam, flatShading: true, transparent: true, opacity: 0.6, roughness: 1, depthWrite: false }),
    smoke: new THREE.MeshStandardMaterial({ color: PALETTE.smoke, flatShading: true, transparent: true, opacity: 0.55, roughness: 1, depthWrite: false }),
    mist: new THREE.MeshStandardMaterial({ color: PALETTE.mist, flatShading: true, transparent: true, opacity: 0.22, roughness: 1, depthWrite: false }),
  };

  constructor(private readonly arena: ArenaDef, private readonly terrain: Terrain, private readonly view: ArenaView, state: Encounter) {
    this.buildGrass();
    this.buildHousePicks();
    this.buildStrips(state);
    this.buildPinePicks(state);
    this.buildVillagers(state);
    this.buildDeadGround(state);
    this.vane = this.buildVane();
    this.group.add(this.vane);
    this.aim = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.4, 28),
      new THREE.MeshBasicMaterial({ color: PALETTE.verb, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.visible = false;
    this.aim.renderOrder = 9;
    this.group.add(this.aim);
  }

  private ground(p: Vec2): number {
    return isOnTile(this.arena, p) ? surfaceHeight(this.arena, this.terrain, p) : 0;
  }

  /** Dry grass: a ring of tall, pale blades per patch; the patch is one pickable mesh. */
  private buildGrass(): void {
    for (const g of this.arena.grass) {
      const parts: THREE.BufferGeometry[] = [];
      const n = Math.max(10, Math.round(g.radius * 16));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + hash(g.id, k, 1) * 0.6;
        const r = g.radius * (0.25 + 0.7 * hash(g.id, k, 2));
        const h = 0.3 + 0.3 * hash(g.id, k, 3);
        const tint = k % 3 === 0 ? PALETTE.dryGrassLight : PALETTE.dryGrass;
        parts.push(part(new THREE.ConeGeometry(0.06, h, 4), tint, {
          position: [Math.cos(a) * r, h / 2 + heightAt(this.terrain, { x: g.position.x + Math.cos(a) * r, y: g.position.y + Math.sin(a) * r }) - heightAt(this.terrain, g.position), Math.sin(a) * r],
          rotation: [(hash(g.id, k, 4) - 0.5) * 0.5, a, (hash(g.id, k, 5) - 0.5) * 0.5],
        }));
      }
      const mesh = new THREE.Mesh(merge(parts), materials().flat);
      mesh.name = g.id;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(g.position.x, heightAt(this.terrain, g.position), g.position.y);
      this.group.add(mesh);
      this.view.allProps.set(g.id, mesh);
    }
  }

  /** Houses are drawn as one merged mesh; each gets an unseen box so it can glow and be clicked. */
  private buildHousePicks(): void {
    for (const h of this.arena.houses) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(h.width, h.height * 1.5, h.depth), new THREE.MeshBasicMaterial({ visible: false }));
      box.name = h.id;
      box.position.set(h.position.x, heightAt(this.terrain, h.position) + h.height * 0.75, h.position.y);
      box.rotation.y = -h.rotation;
      this.group.add(box);
      this.view.allProps.set(h.id, box);
    }
  }

  /** Living pines are instanced decoration; each engine pine gets an unseen cylinder so it can glow and be picked. */
  private buildPinePicks(state: Encounter): void {
    for (const o of state.objects) {
      if (o.kind !== 'living') continue;
      const tree = this.arena.trees.find((t) => Math.abs(t.position.x - o.position.x) < 1e-6 && Math.abs(t.position.y - o.position.y) < 1e-6);
      const h = tree?.height ?? 3;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, h, 8), new THREE.MeshBasicMaterial({ visible: false }));
      cyl.name = o.id;
      cyl.position.set(o.position.x, heightAt(this.terrain, o.position) + h / 2, o.position.y);
      this.group.add(cyl);
      this.view.allProps.set(o.id, cyl);
      if (tree) this.pineIndex.set(o.id, this.arena.trees.filter((t) => t.type === 'pine').indexOf(tree));
    }
  }

  /** A source drawn to death goes grey (spec 6): a pine loses its colour, grass turns to straw-grey. */
  private wither(state: Encounter): void {
    const pines = this.view.scene.getObjectByName('trees-pine') as THREE.InstancedMesh | undefined;
    for (const o of state.objects) {
      if (!o.withered || this.withered.has(o.id)) continue;
      this.withered.add(o.id);
      const k = this.pineIndex.get(o.id);
      if (pines && k !== undefined && k >= 0) {
        // A tint would only multiply the green; swap the instance for a grey tree of the same shape.
        const m = new THREE.Matrix4();
        pines.getMatrixAt(k, m);
        const dead = new THREE.Mesh(pines.geometry, this.witheredMaterial);
        dead.applyMatrix4(m);
        dead.castShadow = true;
        dead.receiveShadow = true;
        this.group.add(dead);
        pines.setMatrixAt(k, new THREE.Matrix4().makeScale(0, 0, 0));
        pines.instanceMatrix.needsUpdate = true;
      }
      const grass = o.kind === 'grass' ? this.view.allProps.get(o.id) : null;
      if (grass) grass.material = this.witheredMaterial;
    }
  }

  /** River strips: a faint ripple ring to pick, an ice slab when frozen, a wall when lifted. */
  private buildStrips(state: Encounter): void {
    const level = this.arena.river.waterLevel;
    const width = this.arena.river.width + this.arena.river.bankSlope;
    for (const o of state.objects) {
      if (!o.river) continue;
      const pick = new THREE.Mesh(
        new THREE.RingGeometry(0.5, 0.95, 24),
        new THREE.MeshBasicMaterial({ color: PALETTE.waterDeep, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
      );
      pick.name = o.id;
      pick.rotation.x = -Math.PI / 2;
      pick.position.set(o.position.x, level + 0.03, o.position.y);
      const ice = new THREE.Mesh(
        part(new THREE.BoxGeometry(width, 0.16, W.riverStripSpacing), PALETTE.ice),
        new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.15, metalness: 0.05 }),
      );
      ice.name = `${o.id}-ice`;
      ice.position.set(o.position.x, level + 0.06, o.position.y);
      ice.receiveShadow = true;
      ice.visible = false;
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(width, 1, W.riverStripSpacing * 0.9),
        new THREE.MeshStandardMaterial({ color: PALETTE.water, flatShading: true, transparent: true, opacity: 0.7, roughness: 0.2, depthWrite: false }),
      );
      wall.name = `${o.id}-wall`;
      wall.visible = false;
      // Held still: a glassy, flat sheet over the strip (the water is there, it just does not move).
      const still = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.05, W.riverStripSpacing),
        new THREE.MeshStandardMaterial({ color: PALETTE.ice, flatShading: true, transparent: true, opacity: 0.75, roughness: 0.05, metalness: 0.2, depthWrite: false }),
      );
      still.name = `${o.id}-still`;
      still.position.set(o.position.x, level + 0.04, o.position.y);
      still.visible = false;
      const t = riverTangent(this.arena, o.position);
      const yaw = -Math.atan2(t.y, t.x) + Math.PI / 2;
      ice.rotation.y = yaw;
      wall.rotation.y = yaw;
      still.rotation.y = yaw;
      this.group.add(pick, ice, wall, still);
      this.view.allProps.set(o.id, pick);
      this.strips.set(o.id, { ice, wall, pick, still });
    }
  }

  /** Villagers: small, unarmed figures that walk at the end of each round. */
  private buildVillagers(state: Encounter): void {
    state.villagers.forEach((v, k) => {
      const mesh = new THREE.Mesh(villagerGeometry(k), materials().flat);
      mesh.name = v.id;
      mesh.castShadow = true;
      mesh.position.set(v.position.x, this.ground(v.position), v.position.y);
      this.group.add(mesh);
      this.villagers.set(v.id, mesh);
    });
  }

  /** Dead ground (spec 8.2 hazard arenas): a dark, cracked ring of old iron where some runes fail. */
  private buildDeadGround(state: Encounter): void {
    const mat = new THREE.MeshBasicMaterial({ color: PALETTE.deadGround, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
    const edge = new THREE.MeshBasicMaterial({ color: PALETTE.deadGround, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    for (const z of state.arena?.deadGround ?? []) {
      const g = new THREE.Group();
      g.name = `dead-${z.id}`;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(z.radius, 40), mat);
      const ring = new THREE.Mesh(new THREE.RingGeometry(z.radius - 0.08, z.radius, 40), edge);
      for (const m of [disc, ring]) {
        m.rotation.x = -Math.PI / 2;
        m.renderOrder = 2;
        g.add(m);
      }
      // A few standing iron stakes around the rim.
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + hash(z.id, k, 1) * 0.4;
        const stake = new THREE.Mesh(part(new THREE.CylinderGeometry(0.04, 0.06, 0.5, 5), PALETTE.deadGround, { position: [0, 0.25, 0] }), materials().flat);
        stake.position.set(Math.cos(a) * z.radius, 0, Math.sin(a) * z.radius);
        stake.rotation.z = (hash(z.id, k, 2) - 0.5) * 0.3;
        g.add(stake);
      }
      g.position.set(z.position.x, this.ground(z.position) + 0.03, z.position.y);
      this.group.add(g);
    }
  }

  private buildVane(): THREE.Group {
    const g = new THREE.Group();
    const post = new THREE.Mesh(part(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), PALETTE.woodDark, { position: [0, 0.8, 0] }), materials().flat);
    const arrow = new THREE.Mesh(
      merge([
        part(new THREE.BoxGeometry(0.7, 0.05, 0.08), PALETTE.silver, { position: [0.1, 1.65, 0] }),
        part(new THREE.ConeGeometry(0.12, 0.3, 4), PALETTE.silver, { position: [0.6, 1.65, 0], rotation: [0, 0, -Math.PI / 2] }),
      ]),
      materials().flat,
    );
    arrow.name = 'vane-arrow';
    g.add(post, arrow);
    const corner = { x: -this.arena.tile.width / 2 + 1.2, y: this.arena.tile.depth / 2 - 1.2 };
    g.position.set(corner.x, heightAt(this.terrain, corner), corner.y);
    g.visible = false;
    return g;
  }

  /** The chosen aim point on the ground (amber ring), or none. */
  showAim(p: Vec2 | null): void {
    this.aim.visible = p !== null;
    if (p) this.aim.position.set(p.x, this.ground(p) + 0.05, p.y);
  }

  update(state: Encounter, time: number, dt: number): void {
    this.wither(state);
    // Strips: ice, walls, gone.
    for (const o of state.objects) {
      const s = o.river ? this.strips.get(o.id) : null;
      if (!s) continue;
      const frozen = o.temperature < 0 && !o.destroyed;
      s.ice.visible = frozen && o.height === 0;
      const lifted = o.height > 0 && !o.destroyed;
      s.wall.visible = lifted;
      s.still.visible = !frozen && !lifted && o.heldBy !== null && !o.destroyed;
      if (lifted) {
        const h = Math.max(0.3, o.height);
        s.wall.scale.y = h;
        s.wall.position.set(o.position.x, this.arena.river.waterLevel + h / 2, o.position.y);
      }
      s.pick.visible = !o.destroyed;
    }
    // Lifted barrels and puddles are walls of water too: they already rise with the lift animation.

    // Hot plates glow.
    for (const o of state.objects) {
      if (o.kind !== 'stone') continue;
      const mesh = this.view.allProps.get(o.id);
      if (!mesh) continue;
      const hot = (o.hotRounds ?? 0) > 0;
      if (hot && mesh.material !== this.hotMaterial) {
        this.hot.set(o.id, mesh.material);
        mesh.material = this.hotMaterial;
      } else if (!hot && mesh.material === this.hotMaterial) {
        mesh.material = this.hot.get(o.id) ?? mesh.material;
      }
    }
    this.hotMaterial.emissiveIntensity = 0.9 + 0.4 * Math.sin(time * 5);

    // Clouds: a cluster of puffs per cloud, easing toward where the engine has them.
    const seen = new Set<string>();
    for (const c of state.clouds) {
      seen.add(c.id);
      let g = this.clouds.get(c.id);
      if (!g) {
        g = this.makeCloud(c);
        this.clouds.set(c.id, g);
        this.group.add(g);
        g.position.set(c.position.x, this.cloudHeight(c), c.position.y);
        g.scale.setScalar(0.01);
      }
      const target = new THREE.Vector3(c.position.x, this.cloudHeight(c), c.position.y);
      g.position.lerp(target, Math.min(1, dt * 3));
      const want = Math.max(0.05, c.radius);
      g.scale.setScalar(g.scale.x + (want - g.scale.x) * Math.min(1, dt * 3));
      g.rotation.y = time * 0.08;
      g.position.y += Math.sin(time * 0.7 + c.position.x) * 0.002;
    }
    for (const [id, g] of this.clouds) {
      if (seen.has(id)) continue;
      g.scale.setScalar(g.scale.x * (1 - Math.min(1, dt * 4)));
      if (g.scale.x < 0.05) {
        this.group.remove(g);
        this.clouds.delete(id);
      }
    }

    // Villagers ease toward where the engine has them; hurt ones sit down.
    for (const v of state.villagers) {
      const m = this.villagers.get(v.id);
      if (!m) continue;
      const target = new THREE.Vector3(v.position.x, this.ground(v.position), v.position.y);
      const before = m.position.clone();
      m.position.lerp(target, Math.min(1, dt * 2.2));
      const moving = before.distanceTo(m.position) > 0.002;
      if (moving) m.rotation.y = Math.atan2(target.x - before.x, target.z - before.z);
      m.position.y += moving ? Math.abs(Math.sin(time * 9)) * 0.05 : 0;
      m.scale.y = v.state === 'hurt' ? 0.55 : 1;
    }

    // The wind vane.
    const wind = state.wind;
    this.vane.visible = wind !== null;
    if (wind) {
      const arrow = this.vane.getObjectByName('vane-arrow');
      if (arrow) arrow.rotation.y = -Math.atan2(wind.dir.y, wind.dir.x) + Math.sin(time * 2) * 0.06;
    }
  }

  private cloudHeight(c: Cloud): number {
    const base = this.ground(c.position);
    return base + (c.kind === 'mist' ? 0.2 : c.kind === 'fog' ? 0.35 : c.kind === 'steam' ? 0.9 : 1.3);
  }

  private makeCloud(c: Cloud): THREE.Group {
    const g = new THREE.Group();
    g.name = c.id;
    const n = 7;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const r = k === 0 ? 0 : 0.45 + 0.2 * hash(c.id, k, 1);
      const m = new THREE.Mesh(this.puff, this.cloudMaterials[c.kind]);
      m.position.set(Math.cos(a) * r, (hash(c.id, k, 2) - 0.5) * 0.25 + (k === 0 ? 0.1 : 0), Math.sin(a) * r);
      const s = (k === 0 ? 0.7 : 0.45) + 0.2 * hash(c.id, k, 3);
      m.scale.set(s, s * (c.kind === 'mist' ? 0.25 : c.kind === 'fog' ? 0.45 : 0.75), s);
      m.renderOrder = 5;
      g.add(m);
    }
    return g;
  }
}

/** The river's direction at the point of its centre line nearest `p`. */
function riverTangent(arena: ArenaDef, p: Vec2): Vec2 {
  const pts = arena.river.points;
  let best = Infinity;
  let dir = { x: 0, y: 1 };
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k]!;
    const b = pts[k + 1]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const l2 = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2));
    const d = Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
    if (d < best) {
      best = d;
      const l = Math.sqrt(l2);
      dir = { x: abx / l, y: aby / l };
    }
  }
  return dir;
}

/** Deterministic 0..1 noise per id and index. */
function hash(id: string, k: number, salt: number): number {
  let h = 2166136261 ^ (k * 374761393) ^ (salt * 668265263);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}
