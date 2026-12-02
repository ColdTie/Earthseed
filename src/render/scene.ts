import * as THREE from 'three';
import type { ArenaDef } from '../data/arenas/types';
import { TUNING } from '../data/tuning';
import type { Encounter } from '../engine/types';
import { surfaceHeight, type Terrain, type Vec3 } from '../world/layout';
import { scatterDecor } from '../world/scatter';
import { propIsDynamic } from '../physics/world';
import { materials } from './materials';
import { buildGround, buildSoil, buildWater } from './models/tile';
import { buildBridge, buildHouses } from './models/structures';
import { buildCobbles, buildDecor, buildTrees } from './models/nature';
import { mageGeometry, propGeometry } from './models/actors';
import { buildLights } from './lights';

export interface ArenaView {
  scene: THREE.Scene;
  /** Movable props driven by physics. */
  props: Map<string, THREE.Mesh>;
  /** Every prop mesh, puddles included (for highlighting). */
  allProps: Map<string, THREE.Mesh>;
  mages: Map<string, THREE.Mesh>;
  /** Points the camera must keep in view. */
  bounds: Vec3[];
  /** Number of drawable objects (an upper bound on draw calls per pass). */
  drawables(): number;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast = true, receive = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

/** Move mages to their engine positions; knocked-out mages tip over. Reads state only. */
export function updateMages(view: ArenaView, arena: ArenaDef, terrain: Terrain, encounter: Encounter): void {
  for (const c of encounter.casters) {
    const m = view.mages.get(c.id);
    if (!m) continue;
    const onTile = Math.abs(c.position.x) <= arena.tile.width / 2 && Math.abs(c.position.y) <= arena.tile.depth / 2;
    const ground = onTile ? surfaceHeight(arena, terrain, c.position) : -arena.tile.soilDepth - 2;
    m.position.set(c.position.x, ground, c.position.y);
    m.visible = onTile;
    m.rotation.z = c.knockedOut === 'collapse' ? Math.PI / 2.2 : 0;
  }
}

/** Build the whole diorama from arena data plus the encounter's casters. */
export function buildScene(arena: ArenaDef, terrain: Terrain, encounter: Encounter): ArenaView {
  const scene = new THREE.Scene();
  const mat = materials();

  scene.add(mesh(buildGround(arena, terrain), mat.flat, 'ground', false, true));
  scene.add(mesh(buildSoil(arena, terrain), mat.flat, 'soil', false, false));
  scene.add(mesh(buildWater(arena, terrain), mat.water, 'water', false, true));
  const bridgeMesh = mesh(buildBridge(arena, terrain), mat.flat, 'bridge');
  scene.add(bridgeMesh);
  scene.add(mesh(buildHouses(arena, terrain), mat.flat, 'houses'));
  for (const trees of buildTrees(arena, terrain)) scene.add(trees);
  scene.add(buildCobbles(arena, terrain));
  for (const d of buildDecor(arena, terrain, scatterDecor(arena))) scene.add(d);

  const props = new Map<string, THREE.Mesh>();
  const allProps = new Map<string, THREE.Mesh>();
  for (const prop of arena.props) {
    if (prop.shape === 'bridge') {
      allProps.set(prop.id, bridgeMesh);
      continue;
    }
    const m = mesh(propGeometry(prop), mat.flat, prop.id, prop.shape !== 'puddle', true);
    const ground = surfaceHeight(arena, terrain, prop.position);
    m.position.set(prop.position.x, prop.shape === 'puddle' ? ground + 0.03 : ground, prop.position.y);
    m.rotation.y = -(prop.rotation ?? 0);
    if (propIsDynamic(prop)) props.set(prop.id, m);
    allProps.set(prop.id, m);
    scene.add(m);
  }

  const mages = new Map<string, THREE.Mesh>();
  const enemies = encounter.casters.filter((c) => c.side === 'enemy');
  for (const c of encounter.casters) {
    const isAdd = c.side === 'enemy' && enemies.indexOf(c) > 0;
    const m = mesh(mageGeometry(c, isAdd), mat.flat, `mage-${c.id}`);
    m.position.set(c.position.x, surfaceHeight(arena, terrain, c.position), c.position.y);
    // Face the river.
    m.rotation.y = c.position.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    mages.set(c.id, m);
    scene.add(m);
  }

  const extent = Math.max(arena.tile.width, arena.tile.depth) * 0.75;
  for (const l of buildLights(extent)) scene.add(l);

  const hw = arena.tile.width / 2;
  const hd = arena.tile.depth / 2;
  const top = Math.max(...arena.trees.map((t) => t.height)) * 0.8;
  const bounds: Vec3[] = [];
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) bounds.push({ x, y: top, z }, { x, y: -arena.tile.soilDepth, z });
  bounds.push({ x: 0, y: -arena.tile.soilDepth - TUNING.scene.underside * 2.1, z: 0 });

  return {
    scene,
    props,
    allProps,
    mages,
    bounds,
    drawables: () => {
      let n = 0;
      scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) n++;
      });
      return n;
    },
  };
}
