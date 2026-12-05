import * as THREE from 'three';
import { LOOK } from '../../data/look';
import { PALETTE as P } from '../../data/palette';
import { next, seedRng } from '../../engine/rng';
import type { Arena, RngState } from '../../engine/types';

/**
 * The world around the floating tile: a sea of cloud just below it and, far beneath, the old forest
 * with a river winding away. The riverbank tile's river spills off its east edge. Everything here is unlit with
 * its light baked in, casts no shadow and is never picked. Distance haze comes from the scene fog,
 * which starts behind the tile (LOOK.backdrop.fogNear), so the tile itself stays clear.
 *
 * The camera is orthographic, so distance never shrinks anything: the far forest reads as far because
 * it is small, hazed and seen through cloud.
 */

const B = LOOK.backdrop;

function rand(seed: number): () => number {
  let s: RngState = seedRng(seed);
  return () => {
    const [v, n] = next(s);
    s = n;
    return v;
  };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * How the far world is lit: by the sun in a cream haze, or by the moon in a blue-black one. `ground`
 * and `cloud` dim the valley and the cloud sea; `haze` is added to every haze amount.
 */
interface Tone {
  light: THREE.Vector3;
  haze: THREE.Color;
  /** The light's colour, multiplied into everything. */
  tint: THREE.Color;
  ground: number;
  cloud: number;
  extraHaze: number;
}

const dir = (d: { x: number; y: number; z: number }) => new THREE.Vector3(d.x, d.y, d.z).normalize();

const DAY: Tone = { light: dir(LOOK.light.sunDirection), haze: new THREE.Color(P.haze), tint: new THREE.Color('#ffffff'), ground: 1, cloud: 1, extraHaze: 0 };
const NIGHT: Tone = {
  light: dir(LOOK.night.moonDirection),
  haze: new THREE.Color(P.nightHaze),
  tint: new THREE.Color(P.moon),
  ground: LOOK.night.backdropGround,
  cloud: LOOK.night.backdropCloud,
  extraHaze: LOOK.night.backdropHaze,
};

/** The tone the backdrop is being built in. */
let tone: Tone = DAY;

/** A colour dimmed for the tone, then pushed toward the haze by `k` in [0, 1]. */
const hazed = (hex: string, k: number, dim = tone.ground) =>
  new THREE.Color(hex).multiplyScalar(dim).multiply(tone.tint).lerp(tone.haze, clamp01(k + tone.extraHaze));

/** Soft light on a face with normal `n`: half-Lambert, between `lo` and `hi`. */
const lightOn = (n: THREE.Vector3, lo: number, hi: number) => lo + (hi - lo) * (0.5 + 0.5 * n.dot(tone.light));

/** Bake flat per-face light into a vertex colour attribute. */
function shadeFaces(source: THREE.BufferGeometry, lo: number, hi: number): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const k = lightOn(b.sub(a).cross(e.subVectors(c, a)).normalize(), lo, hi);
    col.fill(k, i * 3, i * 3 + 9);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const unlit = (extra: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...extra });

/** Height of the valley floor. */
function groundY(x: number, z: number): number {
  return B.valleyY + B.valleyHills * (Math.sin(x * 0.045 + 0.6) * Math.cos(z * 0.052 - 0.3) + 0.45 * Math.sin((x - z) * 0.1));
}

/** Broad patches: above the threshold the old forest grows, below it are glades. */
function forestAt(x: number, z: number): number {
  return Math.sin(x * 0.062 + 1.3) * Math.cos(z * 0.058 - 0.4) + 0.55 * Math.sin(x * 0.13 - z * 0.11 + 2.1) + 0.3 * Math.cos(x * 0.21 + z * 0.19);
}

interface River {
  /** Distance (roughly) from the river's middle. */
  offset(x: number, z: number): number;
  /** Its middle line, end to end across the valley. */
  line: THREE.Vector2[];
}

/** The valley river: a winding line through the point under the falls, running away behind the tile. */
function river(ox: number, oz: number): River {
  const d = new THREE.Vector2(B.riverDir.x, B.riverDir.z).normalize();
  const n = new THREE.Vector2(-d.y, d.x);
  const bend = (s: number) => 8 * Math.sin(s * 0.05 + 0.4) + 3 * Math.sin(s * 0.13 + 1);
  const line: THREE.Vector2[] = [];
  for (let s = -B.valleyRadius; s <= B.valleyRadius; s += 1.5) {
    const b = bend(s);
    line.push(new THREE.Vector2(ox + d.x * s + n.x * b, oz + d.y * s + n.y * b));
  }
  return {
    line,
    offset(x, z) {
      const dx = x - ox, dz = z - oz;
      return Math.abs(dx * n.x + dz * n.y - bend(dx * d.x + dz * d.y));
    },
  };
}

/** The valley floor: low-poly cells, forest floor under the trees, paler glades between. */
function valley(): THREE.Mesh {
  const R = B.valleyRadius;
  const cell = B.valleyCell;
  const pos: number[] = [];
  const col: number[] = [];
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3(), e = new THREE.Vector3();
  const face = (pts: [number, number][], jitter: number) => {
    pts.forEach(([x, z], i) => p[i]!.set(x, groundY(x, z), z));
    const cx = (pts[0]![0] + pts[1]![0] + pts[2]![0]) / 3;
    const cz = (pts[0]![1] + pts[1]![1] + pts[2]![1]) / 3;
    const f = forestAt(cx, cz);
    const base = f > B.forestThreshold ? P.forestFloor : Math.sin(cx * 0.09 + cz * 0.04) > 0.2 ? P.glade : P.gladeDark;
    n.subVectors(p[1]!, p[0]!).cross(e.subVectors(p[2]!, p[0]!)).normalize();
    if (n.y < 0) n.negate();
    const c = hazed(base, B.valleyHaze).multiplyScalar(lightOn(n, 0.84, 1.02) * jitter);
    for (const v of p) {
      pos.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  };
  const r = rand(77);
  for (let x = -R; x < R; x += cell) {
    for (let z = -R; z < R; z += cell) {
      if (Math.hypot(x + cell / 2, z + cell / 2) > R) continue;
      face([[x, z], [x, z + cell], [x + cell, z]], 0.97 + r() * 0.06);
      face([[x + cell, z], [x, z + cell], [x + cell, z + cell]], 0.97 + r() * 0.06);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, unlit({ side: THREE.DoubleSide }));
  m.name = 'valley';
  return m;
}

/** The river as a ribbon lying on the valley floor. */
function riverRibbon(rv: River): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector2();
  const c = hazed(P.valleyRiver, B.valleyHaze * 0.6);
  rv.line.forEach((q, i) => {
    const a = rv.line[Math.max(0, i - 1)]!;
    const b = rv.line[Math.min(rv.line.length - 1, i + 1)]!;
    t.subVectors(b, a).normalize();
    const w = B.riverHalfWidth * (0.85 + 0.15 * Math.sin(i * 0.37));
    for (const side of [-1, 1]) {
      const x = q.x - t.y * w * side;
      const z = q.y + t.x * w * side;
      pos.push(x, groundY(x, z) + 0.25, z);
      col.push(c.r, c.g, c.b);
    }
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, unlit({ side: THREE.DoubleSide }));
  m.name = 'valleyRiver';
  return m;
}

/** The old forest: many small cones, so it reads as far below. */
function forest(r: () => number, rv: River): THREE.InstancedMesh {
  const geo = shadeFaces(new THREE.ConeGeometry(1, 1, 5, 1, true), 0.7, 1.08);
  const mesh = new THREE.InstancedMesh(geo, unlit(), B.trees);
  const tones = [P.forest, P.forestLight, P.forestOlive];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), at = new THREE.Vector3();
  const r0 = B.forestInner ** 2, r1 = B.forestOuter ** 2;
  let n = 0;
  for (let tries = 0; tries < B.trees * 6 && n < B.trees; tries++) {
    const rad = Math.sqrt(r0 + r() * (r1 - r0));
    const ang = r() * Math.PI * 2;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    // Thicker toward the heart of each patch, thinning at its edge.
    if (forestAt(x, z) < B.forestThreshold + 0.5 * r()) continue;
    if (rv.offset(x, z) < B.riverHalfWidth + 1.2) continue;
    const k = B.treeSize[0] + r() * (B.treeSize[1] - B.treeSize[0]);
    const h = k * (2.4 + r() * 1.0);
    s.set(k, h, k);
    at.set(x, groundY(x, z) + h / 2 - 0.1, z);
    mesh.setMatrixAt(n, m.compose(at, q, s));
    mesh.setColorAt(n, hazed(tones[Math.floor(r() * tones.length)]!, B.treeHaze).multiplyScalar(0.92 + r() * 0.14));
    n++;
  }
  mesh.count = n;
  mesh.name = 'forest';
  return mesh;
}

interface Puff {
  pos: THREE.Vector3;
  scale: THREE.Vector3;
  color: THREE.Color;
}

/** Clusters of soft puffs: a sea of cloud around and under the tile, lower where it is near. */
function cloudPuffs(r: () => number, a: Arena): Puff[] {
  const puffs: Puff[] = [];
  const half = Math.hypot(a.maxX - a.minX, a.maxY - a.minY) / 2;
  const inner = half * 0.6;
  for (let c = 0; c < B.clouds; c++) {
    const ang = r() * Math.PI * 2;
    const rad = inner + (B.cloudRadius - inner) * r() ** 1.3;
    const y = rad < half + 3 ? -7 - r() * 5 : -4.5 - r() * 7.5;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const size = B.cloudSize[0] + r() * (B.cloudSize[1] - B.cloudSize[0]);
    const count = 4 + Math.floor(r() * 4);
    for (let k = 0; k < count; k++) {
      const s = size * (0.55 + r() * 0.7);
      const pos = new THREE.Vector3(cx + (r() * 2 - 1) * size * 1.7, y + (r() * 2 - 1) * 0.3 * size, cz + (r() * 2 - 1) * size * 1.7);
      puffs.push({ pos, scale: new THREE.Vector3(s * 1.3, s * 0.6, s * 1.1), color: hazed(P.cloud, B.cloudHaze * smooth(-4, -13, pos.y), tone.cloud) });
    }
  }
  return puffs;
}

function puffMesh(puffs: Puff[], name: string): THREE.InstancedMesh {
  const geo = shadeFaces(new THREE.IcosahedronGeometry(1, 1), 0.8, 1.03);
  const mesh = new THREE.InstancedMesh(geo, unlit(), puffs.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  puffs.forEach((p, i) => {
    mesh.setMatrixAt(i, m.compose(p.pos, q, p.scale));
    mesh.setColorAt(i, p.color);
  });
  mesh.name = name;
  return mesh;
}

/** A strip of falling streaks, scrolled down each frame. */
function fallTexture(r: () => number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = P.waterfall;
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 30; i++) {
    g.fillStyle = r() < 0.55 ? 'rgba(255,255,255,0.7)' : 'rgba(95,151,171,0.35)';
    g.fillRect(Math.floor(r() * c.width), Math.floor(r() * c.height), 1 + Math.floor(r() * 2), 12 + Math.floor(r() * 40));
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2.5);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The river pours over the east edge, bowing out and thinning as it falls into the cloud. */
function waterfall(a: Arena, bankY: number, r: () => number): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const z0 = -(bankY + 0.05);
  const z1 = -(a.maxY - 0.04);
  const rows = 16;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const s = i / rows;
    const y = B.fallTop + (B.fallBottom - B.fallTop) * s;
    const x = a.maxX + 0.03 + B.fallBulge * (1 - (1 - s) ** 2);
    const pinch = 0.3 * s;
    const alpha = 0.95 * (1 - smooth(0.35, 1, s));
    pos.push(x, y, z0 - pinch, x, y, z1 + pinch);
    uv.push(0, 1 - s, 1, 1 - s);
    col.push(1, 1, 1, alpha, 1, 1, 1, alpha);
    if (i < rows) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  const texture = fallTexture(r);
  const mesh = new THREE.Mesh(geo, unlit({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  mesh.name = 'waterfall';
  return { mesh, texture };
}

export interface Backdrop {
  group: THREE.Group;
  /** Drift the clouds and run the waterfall. `t` is in real seconds. */
  animate(t: number): void;
}

/**
 * The world below the tile. By day the tile's river pours off its east edge; at night (`night`) the
 * forest tile has no river of its own, so there is no waterfall, and everything is moonlit.
 */
export function buildBackdrop(a: Arena, night = false): Backdrop {
  tone = night ? NIGHT : DAY;
  try {
    return build(a);
  } finally {
    tone = DAY;
  }
}

function build(a: Arena): Backdrop {
  const r = rand(4021);
  const group = new THREE.Group();
  group.name = 'backdrop';

  // Where the valley river starts: under the falls, or under the tile's east edge when it has no river.
  const bankY = a.riverBankY;
  const fallX = a.maxX + B.fallBulge;
  const fallZ = bankY === null ? 0 : -(bankY + a.maxY) / 2;
  const rv = river(fallX, fallZ);
  group.add(valley(), riverRibbon(rv), forest(r, rv));

  const drift = new THREE.Group();
  drift.add(puffMesh(cloudPuffs(r, a), 'clouds'));
  group.add(drift);

  let fall: { mesh: THREE.Mesh; texture: THREE.CanvasTexture } | null = null;
  if (bankY !== null) {
    fall = waterfall(a, bankY, r);
    const spray: Puff[] = [];
    for (let k = 0; k < 8; k++) {
      const s = 0.5 + r() * 0.6;
      spray.push({
        pos: new THREE.Vector3(fallX + (r() * 2 - 1) * 1.1, B.fallBottom + 2 + (r() * 2 - 1) * 0.5, fallZ + (r() * 2 - 1) * 1.5),
        scale: new THREE.Vector3(s * 1.2, s * 0.7, s),
        color: new THREE.Color(P.cloud),
      });
    }
    group.add(fall.mesh, puffMesh(spray, 'spray'));
  }

  group.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = false;
  });

  return {
    group,
    animate(t) {
      drift.rotation.y = t * B.cloudDrift;
      if (fall) fall.texture.offset.y = t * B.fallSpeed;
    },
  };
}
