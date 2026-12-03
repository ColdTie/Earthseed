/**
 * Pure arena geometry shared by the engine, physics and renderer.
 * Engine (x, y) on the tile maps to world (x, height, y); Y is up, 1 unit = 1 m.
 */
import { TUNING } from '../data/tuning';
import type { ArenaDef, HouseDef, Point, PropDef } from '../data/arenas/types';
import type { Obstacle, RiverInfo, WorldObject } from '../engine/types';
import { next, seedRng } from '../engine/rng';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function toWorld(p: Point, height = 0): Vec3 {
  return { x: p.x, y: height, z: p.y };
}

export function toTile(v: Vec3): Point {
  return { x: v.x, y: v.z };
}

// ── Distances ──────────────────────────────────────────────────────────────

export { distanceToSegment, distanceToPolyline } from '../engine/geometry';
import { distanceToPolyline } from '../engine/geometry';

/** Centre-line x of the river at a given y (linear between points). */
export function riverCenterX(arena: ArenaDef, y: number): number {
  const pts = arena.river.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (y >= a.y && y <= b.y) {
      const t = b.y === a.y ? 0 : (y - a.y) / (b.y - a.y);
      return a.x + (b.x - a.x) * t;
    }
  }
  return y < pts[0]!.y ? pts[0]!.x : pts[pts.length - 1]!.x;
}

export function isInRiver(arena: ArenaDef, p: Point): boolean {
  return distanceToPolyline(p, arena.river.points) <= arena.river.width / 2;
}

/** Inside the river channel including its sloped banks. */
export function isInChannel(arena: ArenaDef, p: Point, extra = 0): boolean {
  return distanceToPolyline(p, arena.river.points) <= arena.river.width / 2 + arena.river.bankSlope + extra;
}

export function isOnTile(arena: ArenaDef, p: Point, margin = 0): boolean {
  return Math.abs(p.x) <= arena.tile.width / 2 - margin && Math.abs(p.y) <= arena.tile.depth / 2 - margin;
}

/** Point inside a (rotated) house footprint, grown by `margin`. */
export function isInHouse(house: HouseDef, p: Point, margin = 0): boolean {
  const dx = p.x - house.position.x;
  const dy = p.y - house.position.y;
  const c = Math.cos(-house.rotation);
  const s = Math.sin(-house.rotation);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= house.width / 2 + margin && Math.abs(ly) <= house.depth / 2 + margin;
}

export function isOnPath(arena: ArenaDef, p: Point, extra = 0): boolean {
  return distanceToPolyline(p, arena.path.points) <= arena.path.width / 2 + extra;
}

// ── Terrain ────────────────────────────────────────────────────────────────

/** Smooth bank profile: 0 on the banks, -bedDepth in the bed. */
export function riverProfile(arena: ArenaDef, p: Point): number {
  const { width, bankSlope, bedDepth } = arena.river;
  const d = distanceToPolyline(p, arena.river.points);
  const half = width / 2;
  if (d <= half) return -bedDepth;
  if (d >= half + bankSlope) return 0;
  const t = (d - half) / bankSlope;
  const smooth = t * t * (3 - 2 * t);
  return -bedDepth * (1 - smooth);
}

/** Height grid shared by the renderer and the physics heightfield. */
export interface Terrain {
  cols: number; // cells along x
  rows: number; // cells along y (world z)
  cell: number;
  minX: number;
  minY: number;
  /** (cols+1)·(rows+1) heights, index = j·(cols+1) + i, i along x, j along y. */
  heights: Float32Array;
}

export function buildTerrain(arena: ArenaDef): Terrain {
  const cell = TUNING.scene.terrainCell;
  const cols = Math.round(arena.tile.width / cell);
  const rows = Math.round(arena.tile.depth / cell);
  const minX = -arena.tile.width / 2;
  const minY = -arena.tile.depth / 2;
  const heights = new Float32Array((cols + 1) * (rows + 1));
  let rng = seedRng(arena.decorSeed);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const p = { x: minX + i * cell, y: minY + j * cell };
      const [r, nr] = next(rng);
      rng = nr;
      const base = riverProfile(arena, p);
      // Bumps on the grass only; the bed and path stay smooth.
      const flat = base < 0 || isOnPath(arena, p, 0.2) || arena.houses.some((h) => isInHouse(h, p, 0.4));
      const jitter = flat ? 0 : (r - 0.5) * 2 * TUNING.scene.terrainJitter;
      heights[j * (cols + 1) + i] = base + jitter;
    }
  }
  return { cols, rows, cell, minX, minY, heights };
}

export function terrainVertex(t: Terrain, i: number, j: number): number {
  return t.heights[j * (t.cols + 1) + i] ?? 0;
}

/** Ground height at any tile point: bilinear over the terrain grid. */
export function heightAt(t: Terrain, p: Point): number {
  const fx = Math.max(0, Math.min(t.cols, (p.x - t.minX) / t.cell));
  const fy = Math.max(0, Math.min(t.rows, (p.y - t.minY) / t.cell));
  const i = Math.min(t.cols - 1, Math.floor(fx));
  const j = Math.min(t.rows - 1, Math.floor(fy));
  const u = fx - i;
  const v = fy - j;
  const h00 = terrainVertex(t, i, j);
  const h10 = terrainVertex(t, i + 1, j);
  const h01 = terrainVertex(t, i, j + 1);
  const h11 = terrainVertex(t, i + 1, j + 1);
  return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
}

/** Point on the bridge deck. */
export function isOnBridge(arena: ArenaDef, p: Point): boolean {
  const b = arena.bridge;
  return Math.abs(p.x - b.center.x) <= b.length / 2 && Math.abs(p.y - b.center.y) <= b.width / 2;
}

/** Height something rests on: the ground, or the deck where the bridge is. */
export function surfaceHeight(arena: ArenaDef, t: Terrain, p: Point): number {
  const ground = heightAt(t, p);
  return isOnBridge(arena, p) ? Math.max(ground, arena.bridge.deckHeight) : ground;
}

// ── Engine bridge ──────────────────────────────────────────────────────────

type ObjectSetup = Omit<WorldObject, 'height' | 'speed' | 'heldBy'>;

/**
 * Everything the engine can act on: props (puddles included), the houses, the grass
 * and the river in strips. Decoration (live pines, the path) is left out.
 */
export function arenaObjects(arena: ArenaDef): ObjectSetup[] {
  return [...propObjects(arena), ...houseObjects(arena), ...grassObjects(arena), ...treeObjects(arena), ...riverStrips(arena)];
}

export function propObjects(arena: ArenaDef): ObjectSetup[] {
  return arena.props.map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    material: p.material,
    mass: p.mass,
    temperature: p.temperature,
    position: { ...p.position },
    radius: propRadius(p),
    ...(p.shape === 'bridge' ? { fixed: true } : {}),
    ...(p.shape === 'deadTree' ? { fallLength: p.size } : {}),
  }));
}

/** Houses are fixed, flammable, and heavy: they can only burn. */
export function houseObjects(arena: ArenaDef): ObjectSetup[] {
  return arena.houses.map((h) => ({
    id: h.id,
    name: 'stone house',
    kind: 'house',
    material: 'timber',
    mass: Math.round(h.width * h.depth * 120),
    temperature: 12,
    position: { ...h.position },
    radius: Math.max(h.width, h.depth) / 2,
    fixed: true,
  }));
}

/** Dry grass patches: light, fixed, the first thing a fire walks along, and a little life to draw. */
export function grassObjects(arena: ArenaDef): ObjectSetup[] {
  return arena.grass.map((g) => ({
    id: g.id,
    name: 'dry grass',
    kind: 'grass',
    material: 'grass',
    mass: Math.round(Math.PI * g.radius * g.radius * 0.4 * 10) / 10,
    temperature: 12,
    position: { ...g.position },
    radius: g.radius,
    fixed: true,
    life: { energy: TUNING.life.grassLife, max: TUNING.life.grassLife },
  }));
}

/** Living pines: fixed, never burn, block walking, and are full of life (spec 6). No rune targets them (`wood` is dead wood). */
export function treeObjects(arena: ArenaDef): ObjectSetup[] {
  return arena.trees.map((t, k) => {
    const life = Math.round(t.height * TUNING.life.pineLifePerMetre);
    return {
      id: `pine-${k + 1}`,
      name: 'pine',
      kind: 'living',
      material: 'greenwood',
      mass: Math.round(t.height * 120),
      temperature: 12,
      position: { ...t.position },
      radius: 0.45,
      fixed: true,
      life: { energy: life, max: life },
    };
  });
}

/** The river as strips along its centre line: each is the skin of water a spell can freeze, lift or hold. */
export function riverStrips(arena: ArenaDef): ObjectSetup[] {
  const W = TUNING.world;
  const pts = arena.river.points;
  const out: ObjectSetup[] = [];
  let carry = W.riverStripSpacing / 2;
  let k = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let d = carry;
    while (d <= len) {
      const t = d / len;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (isOnTile(arena, p, W.riverStripRadius * 0.5)) {
        k += 1;
        out.push({
          id: `river-${k}`, name: 'river strip', kind: 'water', material: 'water', mass: W.riverStripMass, temperature: W.riverTemperature,
          position: p, radius: W.riverStripRadius, river: true,
        });
      }
      d += W.riverStripSpacing;
    }
    carry = d - len;
  }
  return out;
}

/** Footprint radius of a prop on the ground. */
export function propRadius(p: PropDef): number {
  switch (p.shape) {
    case 'log':
      return p.size / 2;
    case 'deadTree':
      return 0.3;
    case 'bridge':
      return p.size / 2;
    default:
      return p.size;
  }
}

/** Houses as engine obstacles. Engine rotation matches the arena's (counter-clockwise on the tile). */
export function arenaObstacles(arena: ArenaDef): Obstacle[] {
  return arena.houses.map((h) => ({ center: { ...h.position }, halfX: h.width / 2, halfY: h.depth / 2, rotation: h.rotation }));
}

/** The river and bridge, as the engine needs them. */
export function arenaRiver(arena: ArenaDef): RiverInfo {
  const bridgeProp = arena.props.find((p) => p.shape === 'bridge');
  const b = arena.bridge;
  return {
    points: arena.river.points.map((p) => ({ ...p })),
    halfWidth: arena.river.width / 2 + arena.river.bankSlope * 0.5,
    bridge: bridgeProp ? { id: bridgeProp.id, center: { ...b.center }, halfLength: b.length / 2, halfWidth: b.width / 2 } : null,
  };
}

// ── Validation ─────────────────────────────────────────────────────────────

/** List layout problems. An empty list means the arena is sound. */
export function validateArena(arena: ArenaDef): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const prop of arena.props) {
    if (ids.has(prop.id)) problems.push(`Duplicate prop id ${prop.id}.`);
    ids.add(prop.id);
    if (prop.shape === 'bridge') continue; // the bridge is checked below
    const r = propRadius(prop);
    if (!isOnTile(arena, prop.position, r)) problems.push(`${prop.id} is off the tile.`);
    if (arena.houses.some((h) => isInHouse(h, prop.position, prop.shape === 'log' ? 0.3 : r))) problems.push(`${prop.id} is inside a house.`);
    if (isInChannel(arena, prop.position, prop.shape === 'log' ? 0.3 : r)) problems.push(`${prop.id} is in the river.`);
  }
  for (const [id, p] of Object.entries(arena.starts)) {
    if (!isOnTile(arena, p, 0.5)) problems.push(`Start ${id} is off the tile.`);
    if (isInChannel(arena, p)) problems.push(`Start ${id} is in the river.`);
    if (arena.houses.some((h) => isInHouse(h, p, 0.4))) problems.push(`Start ${id} is inside a house.`);
  }
  for (const g of arena.grass) {
    if (ids.has(g.id)) problems.push(`Duplicate id ${g.id}.`);
    ids.add(g.id);
    if (!isOnTile(arena, g.position, g.radius)) problems.push(`${g.id} is off the tile.`);
    if (isInChannel(arena, g.position, g.radius * 0.5)) problems.push(`${g.id} is in the river.`);
    if (arena.houses.some((h) => isInHouse(h, g.position, g.radius * 0.5))) problems.push(`${g.id} is inside a house.`);
  }
  for (const h of arena.houses) {
    if (ids.has(h.id)) problems.push(`Duplicate id ${h.id}.`);
    ids.add(h.id);
  }
  for (const [n, tree] of arena.trees.entries()) {
    if (!isOnTile(arena, tree.position, 0.3)) problems.push(`Tree ${n} is off the tile.`);
    if (isInChannel(arena, tree.position)) problems.push(`Tree ${n} is in the river.`);
    if (arena.houses.some((h) => isInHouse(h, tree.position, 0.5))) problems.push(`Tree ${n} is inside a house.`);
  }
  for (const [n, h] of arena.houses.entries()) {
    const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => {
      const c = Math.cos(h.rotation);
      const s = Math.sin(h.rotation);
      const lx = (sx * h.width) / 2;
      const ly = (sy * h.depth) / 2;
      return { x: h.position.x + lx * c - ly * s, y: h.position.y + lx * s + ly * c };
    }));
    if (corners.some((c) => !isOnTile(arena, c, 0.2))) problems.push(`House ${n} hangs off the tile.`);
    if (corners.some((c) => isInChannel(arena, c))) problems.push(`House ${n} is in the river.`);
  }
  // The bridge must start and end on dry banks and cross the water in between.
  const { center, length } = arena.bridge;
  const west = { x: center.x - length / 2, y: center.y };
  const east = { x: center.x + length / 2, y: center.y };
  if (isInChannel(arena, west) || isInChannel(arena, east)) problems.push('The bridge does not reach both banks.');
  if (!isInRiver(arena, center)) problems.push('The bridge does not cross the river.');
  return problems;
}
