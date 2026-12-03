import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import { TUNING } from '../data/tuning';
import type { ArenaDef } from '../data/arenas/types';
import type { CastPreview } from '../engine/preview';
import type { Encounter } from '../engine/types';
import { isOnTile, surfaceHeight, type Terrain, type Vec3 } from '../world/layout';
import { flingArc, liftLine, slidePath, throwArc } from '../world/trajectory';
import type { ArenaView } from './scene';

const MAX_DOTS = 400;

/**
 * The trajectory ghost: dotted paths and faint copies showing what the
 * previewed spell will do. Built from the engine preview, so it never lies.
 */
export class Ghost {
  readonly group = new THREE.Group();
  private readonly dots: THREE.InstancedMesh;
  private readonly marker: THREE.Mesh;
  private readonly copies: THREE.Mesh[] = [];
  private readonly ghostMat = new THREE.MeshBasicMaterial({ color: PALETTE.verb, transparent: true, opacity: 0.35, depthWrite: false });
  private readonly amber = new THREE.Color(PALETTE.verb);
  private readonly red = new THREE.Color(PALETTE.danger);
  private readonly fire = new THREE.Color(PALETTE.fuelFlow);

  constructor(private readonly arena: ArenaDef, private readonly terrain: Terrain, private readonly view: ArenaView) {
    this.dots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.06, 6, 4),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }),
      MAX_DOTS,
    );
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.46, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.verb, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.group.add(this.dots, this.marker);
    this.group.renderOrder = 10;
  }

  private ground(p: { x: number; y: number }): number {
    return isOnTile(this.arena, p) ? surfaceHeight(this.arena, this.terrain, p) : 0;
  }

  private copyOf(source: THREE.Mesh, at: Vec3, color: THREE.Color, k: number): void {
    let c = this.copies[k];
    if (!c) {
      c = new THREE.Mesh(source.geometry, this.ghostMat.clone());
      this.copies[k] = c;
      this.group.add(c);
    }
    c.geometry = source.geometry;
    c.quaternion.copy(source.quaternion);
    c.rotation.z = 0;
    c.position.set(at.x, at.y, at.z);
    (c.material as THREE.MeshBasicMaterial).color.copy(color);
    c.visible = true;
  }

  update(preview: CastPreview | null, state: Encounter, casterId: string): void {
    for (const c of this.copies) c.visible = false;
    this.marker.visible = false;
    (this.marker.material as THREE.MeshBasicMaterial).color.copy(this.amber);
    this.dots.count = 0;
    if (!preview || !preview.ok) return;

    const paths: { pts: Vec3[]; danger: boolean; fire?: boolean }[] = [];
    const landed = new Set(preview.landings.map((l) => l.id));
    let copy = 0;
    const out = new Set(preview.knockouts.filter((k) => k.reason === 'offTile').map((k) => k.id));
    const caster = state.casters.find((c) => c.id === casterId);

    for (const m of preview.moves) {
      if (landed.has(m.id)) continue;
      const from = { x: m.from.x, y: this.ground(m.from), z: m.from.y };
      const to = { x: m.to.x, y: this.ground(m.to), z: m.to.y };
      const mage = this.view.mages.get(m.id);
      if (mage) {
        const danger = out.has(m.id);
        paths.push({ pts: slidePath(from, to), danger });
        this.copyOf(mage, to, danger ? this.red : this.amber, copy++);
      } else if (state.objects.find((o) => o.id === m.id)?.fallLength) {
        // A toppling tree: show where it will lie.
        const o = state.objects.find((x) => x.id === m.id)!;
        const len = o.fallLength ?? 0;
        const dx = m.to.x - m.from.x;
        const dy = m.to.y - m.from.y;
        const l = Math.hypot(dx, dy) || 1;
        const tip = { x: m.from.x + (dx / l) * len, y: m.from.y + (dy / l) * len };
        paths.push({ pts: slidePath({ ...from, y: from.y + 0.1 }, { x: tip.x, y: this.ground(tip) + 0.1, z: tip.y }), danger: false });
        this.marker.position.set(tip.x, this.ground(tip) + 0.05, tip.y);
        this.marker.visible = true;
      } else {
        const fling = preview.flings.find((f) => f.id === m.id);
        const speed = fling?.speed ?? 15;
        paths.push({ pts: throwArc({ ...from, y: from.y + 0.3 }, to, speed), danger: false });
        this.marker.position.set(to.x, to.y + 0.05, to.z);
        this.marker.visible = true;
      }
    }
    // Thrown things: an arc to where they come down, and a ring there (red if it falls short).
    for (const l of preview.landings) {
      const from = { x: l.from.x, y: this.ground(l.from) + 0.3, z: l.from.y };
      const to = { x: l.to.x, y: this.ground(l.to) + 0.05, z: l.to.y };
      const d = Math.hypot(l.to.x - l.from.x, l.to.y - l.from.y);
      paths.push({ pts: throwArc(from, to, Math.sqrt(TUNING.physics.gravity * Math.max(d, 1))), danger: l.short });
      this.marker.position.set(to.x, to.y, to.z);
      (this.marker.material as THREE.MeshBasicMaterial).color.copy(l.short ? this.red : this.amber);
      this.marker.visible = true;
    }
    // Fuel: heat flowing from the fire to the caster.
    if (preview.fuel && caster) {
      const src = state.objects.find((o) => o.id === preview.fuel!.id);
      if (src) {
        const a = { x: src.position.x, y: this.ground(src.position) + 0.8, z: src.position.y };
        const b = { x: caster.position.x, y: this.ground(caster.position) + 1.2, z: caster.position.y };
        paths.push({ pts: throwArc(a, b, 4), danger: false, fire: true });
      }
    }
    for (const f of preview.flings) {
      if (preview.moves.some((m) => m.id === f.id)) continue;
      const o = state.objects.find((x) => x.id === f.id);
      if (!o || !caster) continue;
      const from = { x: o.position.x, y: this.ground(o.position) + 0.3, z: o.position.y };
      const dir = { x: o.position.x - caster.position.x, y: o.position.y - caster.position.y };
      const pts = flingArc(from, dir, f.speed, 0);
      paths.push({ pts, danger: false });
      const end = pts[pts.length - 1]!;
      this.marker.position.set(end.x, this.ground({ x: end.x, y: end.z }) + 0.05, end.z);
      this.marker.visible = true;
    }
    for (const l of preview.lifts) {
      const mesh = this.view.allProps.get(l.id);
      const o = state.objects.find((x) => x.id === l.id);
      if (!mesh || !o) continue;
      const base = { x: o.position.x, y: this.ground(o.position), z: o.position.y };
      paths.push({ pts: liftLine(base, l.height), danger: false });
      this.copyOf(mesh, { x: mesh.position.x, y: mesh.position.y + l.height, z: mesh.position.z }, this.amber, copy++);
    }

    // Lay dots along every path at a fixed spacing.
    const m = new THREE.Matrix4();
    let n = 0;
    for (const p of paths) {
      const color = p.fire ? this.fire : p.danger ? this.red : this.amber;
      for (let i = 0; i < p.pts.length - 1 && n < MAX_DOTS; i++) {
        const a = p.pts[i]!;
        const b = p.pts[i + 1]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const steps = Math.max(1, Math.round(len / TUNING.ui.ghostDash));
        for (let s = 0; s < steps && n < MAX_DOTS; s++) {
          const t = s / steps;
          m.makeTranslation(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
          this.dots.setMatrixAt(n, m);
          this.dots.setColorAt(n, color);
          n++;
        }
      }
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
  }
}
