import * as THREE from 'three';
import { LOOK } from '../../data/look';
import { NIGHT_CAMP, NIGHT_TRACK } from '../../data/night';
import { PALETTE as P } from '../../data/palette';
import type { Arena, Vec2 } from '../../engine/types';
import { merge, part } from '../geometry';
import { ball, box, cone } from './parts';
import { CLOTH } from './rig';
import { birch, buildGround, C, groundHeight, pine, rand, toScene, type Canopy, type Scenery } from './tile';

/**
 * The night camp's tile: forest floor under old oaks, a deer track coming in from the west, and the
 * family's camp in the hollow to the east: a banked fire and four bedrolls. Ground (x, y) as in the
 * engine; scene x east, y up, z south.
 */

const N = LOOK.night;

/** The deer track, from the west edge along the men's stops to the edge of the camp. */
function trackLine(a: Arena): Vec2[] {
  const stops = NIGHT_TRACK.spearman;
  return [{ x: a.minX, y: stops[0]!.y + 0.15 }, ...stops, { x: NIGHT_CAMP.fire.x - 1.2, y: NIGHT_CAMP.fire.y + 0.1 }];
}

function distToLine(line: Vec2[], x: number, y: number): number {
  let best = Infinity;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1]!, b = line[k]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t)));
  }
  return best;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The camp clearing: below 1 inside it. */
const CLEARING = { x: NIGHT_CAMP.fire.x + 0.6, y: NIGHT_CAMP.fire.y - 0.1, rx: 2.7, ry: 2.4 };
const inClearing = (x: number, y: number) => Math.hypot((x - CLEARING.x) / CLEARING.rx, (y - CLEARING.y) / CLEARING.ry);

/** Leaf litter with drifts of moss, trodden bare in the camp and along the track, ash at the fire. */
function forestPaint(a: Arena, r: () => number) {
  const line = trackLine(a);
  const fire = NIGHT_CAMP.fire;
  return (x: number, y: number): THREE.Color => {
    const n = 0.5 + 0.3 * Math.sin(x * 0.8 + Math.cos(y * 0.9) * 1.3) + 0.2 * Math.sin(y * 1.1 - x * 0.4);
    let c = n > 0.7 ? C(P.forestMossDark).lerp(C(P.forestMoss), (n - 0.7) * 3) : C(P.leafLitterDark).lerp(C(P.leafLitter), n);
    c.lerp(r() > 0.5 ? C(P.leafLitter) : C(P.forestMossDark), 0.08 + r() * 0.12);
    const camp = inClearing(x, y);
    if (camp < 1) c = C(P.campEarth).lerp(c, smooth(0.65, 1, camp));
    const track = distToLine(line, x, y) + 0.08 * Math.sin(x * 2.3 + y);
    if (track < 0.55) c = C(P.trackEarth).lerp(c, smooth(0.22, 0.55, track));
    const d = Math.hypot(x - fire.x, y - fire.y);
    if (d < 0.75) c = C(P.ash).lerp(c, smooth(0.35, 0.75, d));
    return c;
  };
}

/** A cylinder's rotation that stands it along `dir`. */
function along(dir: THREE.Vector3): [number, number, number] {
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  return [e.x, e.y, e.z];
}

/** A direction from the vertical: `tilt` radians off upright, toward the bearing `az` (scene x toward −z). */
const lean = (az: number, tilt: number) => new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), -Math.sin(tilt) * Math.sin(az));

/**
 * An old oak: a trunk as wide as the engine's (radius R at the root flare), great limbs, and a broad
 * crown high up. The crown is its own mesh so it can fade.
 */
function oldOak(R: number, r: () => number): { wood: THREE.BufferGeometry; crown: THREE.BufferGeometry; centre: THREE.Vector3; radius: number } {
  const wood: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(R * 0.62, R * 0.92, 2.4, 10), P.oldBark, { position: [0, 1.2, 0] }),
    // A burl, and the dark mouth of a hollow.
    ball(R * 0.28, P.oldBarkDark, [R * 0.55, 0.95, -R * 0.35], [1, 1.3, 0.8]),
    ball(R * 0.2, '#2a221b', [-R * 0.25, 0.7, R * 0.68], [1.0, 1.6, 0.35]),
  ];
  // Root flares spreading over the ground, their outer ends sinking into it.
  for (let k = 0; k < 7; k++) {
    const az = (k / 7) * Math.PI * 2 + r() * 0.5;
    const len = R * (0.7 + r() * 0.4);
    wood.push(part(new THREE.IcosahedronGeometry(1, 0), k % 2 ? P.oldBark : P.oldBarkDark, {
      position: [Math.cos(az) * R * 0.8, 0.1, -Math.sin(az) * R * 0.8],
      rotation: [0, az, -0.22],
      scale: [len, R * 0.3, R * 0.3],
    }));
  }
  // Great limbs from the top of the trunk, and a clump of leaves at each tip.
  const top = new THREE.Vector3(0, 2.2, 0);
  const crown: THREE.BufferGeometry[] = [];
  const leaf = () => (r() > 0.5 ? P.oldLeaf : P.oldLeafDark);
  const limbs = 5;
  for (let k = 0; k < limbs; k++) {
    const dir = lean((k / limbs) * Math.PI * 2 + r() * 0.6, 0.75 + r() * 0.25);
    const len = 1.5 + r() * 0.5;
    const mid = top.clone().addScaledVector(dir, len / 2);
    wood.push(part(new THREE.CylinderGeometry(0.09, 0.24, len, 6), P.oldBark, { position: [mid.x, mid.y, mid.z], rotation: along(dir) }));
    const tip = top.clone().addScaledVector(dir, len);
    crown.push(ball(0.85 + r() * 0.3, leaf(), [tip.x, tip.y + 0.35, tip.z], [1.15, 0.72, 1.15], 1));
  }
  crown.push(ball(1.35, leaf(), [0, 3.85, 0], [1.2, 0.75, 1.2], 1));
  crown.push(ball(0.9, leaf(), [0.3, 4.45, -0.2], [1.1, 0.7, 1.1], 1));
  return { wood: merge(wood), crown: merge(crown), centre: new THREE.Vector3(0, 3.75, 0), radius: 2.3 };
}

/** A fern: fronds arching out from one root. */
function fern(at: [number, number, number], s: number, r: () => number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const fronds = 5 + Math.floor(r() * 3);
  for (let k = 0; k < fronds; k++) {
    const dir = lean((k / fronds) * Math.PI * 2 + r() * 0.5, 0.9 + r() * 0.3);
    const len = (0.4 + r() * 0.2) * s;
    const mid = new THREE.Vector3(...at).addScaledVector(dir, len / 2);
    out.push(part(new THREE.ConeGeometry(0.07 * s, len, 3), r() > 0.5 ? P.fern : P.fernDark, { position: [mid.x, mid.y, mid.z], rotation: along(dir), scale: [1, 1, 0.3] }));
  }
  return out;
}

function mushrooms(at: [number, number, number], r: () => number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const n = 2 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const x = at[0] + (r() - 0.5) * 0.25, z = at[2] + (r() - 0.5) * 0.25;
    const h = 0.05 + r() * 0.06;
    out.push(part(new THREE.CylinderGeometry(0.012, 0.016, h, 5), P.mushroom, { position: [x, at[1] + h / 2, z] }));
    out.push(part(new THREE.SphereGeometry(0.035 + r() * 0.02, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), P.mushroomCap, { position: [x, at[1] + h - 0.005, z] }));
  }
  return out;
}

/** The banked fire: a ring of stones, charred logs, embers and low flames. */
function buildFire(a: Arena): { group: THREE.Group; light: THREE.PointLight; flames: THREE.Mesh[]; embers: THREE.MeshStandardMaterial } {
  const f = NIGHT_CAMP.fire;
  const base = toScene(f.x, f.y, groundHeight(a, f.x, f.y));
  const group = new THREE.Group();
  group.position.copy(base);
  const r = rand(5);
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 10; k++) {
    const az = (k / 10) * Math.PI * 2 + r() * 0.2;
    const s = 0.09 + r() * 0.05;
    parts.push(ball(s, r() > 0.5 ? P.stone : P.stoneDark, [Math.cos(az) * 0.46, s * 0.4, -Math.sin(az) * 0.46], [1.2, 0.7, 1.0]));
  }
  for (let k = 0; k < 4; k++) {
    const az = (k / 4) * Math.PI * 2 + 0.4;
    const dir = new THREE.Vector3(Math.cos(az), 0.35, -Math.sin(az));
    const mid = dir.clone().multiplyScalar(0.12).setY(0.09);
    parts.push(part(new THREE.CylinderGeometry(0.045, 0.055, 0.62, 6), k % 2 ? P.woodDark : P.bark, { position: [mid.x, mid.y, mid.z], rotation: along(dir) }));
  }
  const stones = new THREE.Mesh(merge(parts), CLOTH);
  stones.castShadow = true;
  stones.receiveShadow = true;
  const embers = new THREE.MeshStandardMaterial({ color: P.ember, emissive: P.ember, emissiveIntensity: 1.6, flatShading: true });
  const emberGeo: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 12; k++) {
    const az = r() * Math.PI * 2, d = r() * 0.24;
    emberGeo.push(new THREE.IcosahedronGeometry(0.03 + r() * 0.03, 0).translate(Math.cos(az) * d, 0.04, -Math.sin(az) * d));
  }
  const glow = new THREE.Mesh(merge(emberGeo.map((g) => part(g, '#ffffff'))), embers);
  const flames: THREE.Mesh[] = [];
  for (const [x, z, h, w, col] of [[0, 0, 0.42, 0.13, P.flame], [0.07, -0.05, 0.3, 0.09, P.flameCore], [-0.08, 0.04, 0.26, 0.08, P.flame]] as const) {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(w, h, 5).translate(0, h / 2, 0),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
    );
    m.position.set(x, 0.06, z);
    m.userData.phase = flames.length * 1.7;
    flames.push(m);
  }
  const light = new THREE.PointLight(P.fireGlow, N.fireIntensity, N.fireDistance, 2);
  light.position.set(0, N.fireHeight, 0);
  group.add(stones, glow, ...flames, light);
  group.name = 'fire';
  return { group, light, flames, embers };
}

const BLANKET: Record<string, string> = {
  abel: P.blanketAbel,
  father: P.blanketFather,
  mother: P.blanketMother,
  sister: P.blanketSister,
};

/** Yaw for a scene object whose +z should point along the ground bearing `angle` (engine radians). */
const yawAlong = (angle: number) => Math.atan2(Math.cos(angle), -Math.sin(angle));

/**
 * A bedroll lying along its angle: the sleeper's feet toward +z, head at −z on a rolled pack, and a
 * top blanket over the legs and body, which `fold` throws back toward the feet.
 */
function bedroll(id: string, r: () => number): { group: THREE.Group; blanket: THREE.Mesh } {
  const group = new THREE.Group();
  const col = BLANKET[id] ?? P.blanketFather;
  const sheet = [
    box(0.72, 0.05, 2.0, P.gambeson, [0, 0.025, 0]),
    box(0.74, 0.06, 0.5, col, [0, 0.03, -0.62]),
    // The rolled pack under the head.
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.55, 7), P.pack, { position: [0, 0.1, -0.88], rotation: [0, 0, Math.PI / 2] }),
  ];
  if (id !== 'abel') sheet.push(box(0.3, 0.22, 0.18, P.leather, [0.52, 0.11, -0.7], [0, r() * 0.6, 0]));
  const under = new THREE.Mesh(merge(sheet), CLOTH);
  under.receiveShadow = true;
  under.castShadow = true;
  const blanket = new THREE.Mesh(merge([box(0.7, 0.24, 1.3, col, [0, 0, 0]), box(0.72, 0.1, 0.12, P.gambeson, [0, 0.06, -0.62])]), CLOTH);
  blanket.castShadow = true;
  blanket.receiveShadow = true;
  setFold(blanket, 0);
  group.add(under, blanket);
  return { group, blanket };
}

/** Tucked in (0) to thrown back toward the feet (1). */
function setFold(blanket: THREE.Mesh, u: number): void {
  blanket.position.set(0, 0.17 - 0.03 * u, 0.28 + 0.5 * u);
  blanket.scale.set(1, 1 + 0.5 * u, 1 - 0.68 * u);
}

export function buildForest(a: Arena): Scenery {
  const r = rand(91);
  const group = new THREE.Group();
  group.add(buildGround(a, forestPaint(a, r), r));
  const at = (x: number, y: number, lift = 0): [number, number, number] => [x, groundHeight(a, x, y) + lift, -y];

  // ---------- trees ----------
  const trees = new Map<string, THREE.Object3D>();
  const canopies: Canopy[] = [];
  for (const t of a.trees) {
    const holder = new THREE.Group();
    holder.position.copy(toScene(t.pos.x, t.pos.y, groundHeight(a, t.pos.x, t.pos.y)));
    holder.rotation.y = r() * Math.PI * 2;
    holder.name = `tree-${t.id}`;
    if (t.kind === 'oldOak' || t.kind === 'oak') {
      const o = oldOak(t.radius, r);
      const wood = new THREE.Mesh(o.wood, CLOTH);
      const crown = new THREE.Mesh(o.crown, CLOTH.clone());
      (crown.material as THREE.MeshStandardMaterial).transparent = true;
      for (const m of [wood, crown]) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      crown.name = `crown-${t.id}`;
      holder.add(wood, crown);
      canopies.push({ mesh: crown, centre: holder.position.clone().add(o.centre), radius: o.radius });
    } else {
      const m = new THREE.Mesh(t.kind === 'birch' ? birch(r) : pine(r), CLOTH);
      m.castShadow = true;
      m.receiveShadow = true;
      holder.add(m);
    }
    group.add(holder);
    trees.set(t.id, holder);
  }

  // ---------- the camp ----------
  const fire = buildFire(a);
  group.add(fire.group);
  const blankets = new Map<string, THREE.Mesh>();
  for (const b of NIGHT_CAMP.bedrolls) {
    const roll = bedroll(b.id, r);
    roll.group.position.copy(toScene(b.pos.x, b.pos.y, groundHeight(a, b.pos.x, b.pos.y)));
    roll.group.rotation.y = yawAlong(b.angle);
    roll.group.name = `bedroll-${b.id}`;
    group.add(roll.group);
    blankets.set(b.id, roll.blanket);
  }

  // ---------- the forest floor ----------
  const line = trackLine(a);
  const clear = (x: number, y: number, margin: number) =>
    distToLine(line, x, y) > 0.7 + margin &&
    inClearing(x, y) > 1.08 &&
    a.trees.every((t) => Math.hypot(x - t.pos.x, y - t.pos.y) > t.radius + 0.25 + margin);
  const decor: THREE.BufferGeometry[] = [];
  const spot = (margin: number, tries = 40): [number, number] | null => {
    for (let k = 0; k < tries; k++) {
      const x = a.minX + 0.3 + r() * (a.maxX - a.minX - 0.6);
      const y = a.minY + 0.3 + r() * (a.maxY - a.minY - 0.6);
      if (clear(x, y, margin)) return [x, y];
    }
    return null;
  };
  for (let k = 0; k < 46; k++) {
    const p = spot(0.1);
    if (p) decor.push(...fern(at(p[0], p[1]), 0.8 + r() * 0.6, r));
  }
  for (let k = 0; k < 14; k++) {
    const p = spot(0);
    if (p) decor.push(...mushrooms(at(p[0], p[1]), r));
  }
  // Moss on the old roots, and stones in the litter.
  for (const t of a.trees) {
    if (t.kind !== 'oldOak') continue;
    for (let k = 0; k < 4; k++) {
      const az = r() * Math.PI * 2;
      const d = t.radius + 0.1 + r() * 0.25;
      decor.push(ball(0.16 + r() * 0.1, r() > 0.5 ? P.forestMoss : P.forestMossDark, at(t.pos.x + Math.cos(az) * d, t.pos.y + Math.sin(az) * d, 0.02), [1.4, 0.45, 1.2]));
    }
  }
  for (let k = 0; k < 16; k++) {
    const p = spot(0);
    if (!p) continue;
    const s = 0.06 + r() * 0.1;
    decor.push(ball(s, r() > 0.5 ? P.stone : P.stoneDark, at(p[0], p[1], s * 0.25), [1.3, 0.6, 1.0]));
  }
  // Undergrowth along the edges: the forest goes on past the tile.
  for (let k = 0; k < 34; k++) {
    const side = k % 4;
    const u = r();
    const x = side < 2 ? a.minX + 0.3 + u * (a.maxX - a.minX - 0.6) : side === 2 ? a.minX + 0.3 : a.maxX - 0.3;
    const y = side === 0 ? a.maxY - 0.3 : side === 1 ? a.minY + 0.3 : a.minY + 0.3 + u * (a.maxY - a.minY - 0.6);
    if (distToLine(line, x, y) < 1.0) continue;
    const s = 0.28 + r() * 0.22;
    decor.push(ball(s, r() > 0.5 ? P.oldLeafDark : P.fernDark, at(x, y, s * 0.55), [1.3, 0.8, 1.2], 0));
  }
  // Firewood stacked against the camp oak, out of anyone's way.
  const camp = a.trees.find((t) => t.id === 'oakCamp');
  if (camp) {
    for (let k = 0; k < 5; k++) {
      const x = camp.pos.x + 0.5 + k * 0.02, y = camp.pos.y + camp.radius + 0.12;
      decor.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), k % 2 ? P.wood : P.woodDark, { position: at(x + (k - 2) * 0.11, y, 0.06 + (k % 2) * 0.09), rotation: [0, 0, Math.PI / 2] }));
    }
  }
  const decorMesh = new THREE.Mesh(merge(decor), CLOTH);
  decorMesh.castShadow = true;
  decorMesh.receiveShadow = true;
  decorMesh.name = 'decor';
  group.add(decorMesh);

  return {
    group,
    trees,
    canopies,
    animate(t) {
      const flicker = 1 + N.fireFlicker * (0.5 * Math.sin(t * 13) + 0.3 * Math.sin(t * 7.3 + 1) + 0.2 * Math.sin(t * 23.1));
      fire.light.intensity = N.fireIntensity * flicker;
      fire.embers.emissiveIntensity = 1.3 + 0.5 * flicker;
      for (const m of fire.flames) {
        const ph = m.userData.phase as number;
        m.scale.set(1, 0.8 + 0.3 * Math.abs(Math.sin(t * 9 + ph)) + 0.1 * Math.sin(t * 17 + ph), 1);
      }
    },
    fold(sleeper, u) {
      const b = blankets.get(sleeper);
      if (b) setFold(b, u);
    },
  };
}
