import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import type { ArenaDef } from '../data/arenas/types';
import { isOnTile, surfaceHeight, type Terrain } from '../world/layout';

/**
 * Movement guide: a soft ring for how far you can walk this turn, plus a
 * footprint where the mouse is (teal if you can go there, red if not).
 */
export class MoveGuide {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly marker: THREE.Mesh;
  private readonly dots: THREE.InstancedMesh;
  private readonly ok = new THREE.Color(PALETTE.target);
  private readonly bad = new THREE.Color(PALETTE.danger);

  constructor(private readonly arena: ArenaDef, private readonly terrain: Terrain) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1, 64),
      new THREE.MeshBasicMaterial({ color: PALETTE.target, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.36, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.target, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.dots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.045, 5, 4),
      new THREE.MeshBasicMaterial({ color: PALETTE.target, transparent: true, opacity: 0.8, depthWrite: false }),
      40,
    );
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.group.add(this.ring, this.marker, this.dots);
    this.group.renderOrder = 9;
    this.hide();
  }

  private y(p: { x: number; y: number }): number {
    return (isOnTile(this.arena, p) ? surfaceHeight(this.arena, this.terrain, p) : 0) + 0.04;
  }

  hide(): void {
    this.ring.visible = false;
    this.marker.visible = false;
    this.dots.count = 0;
  }

  /** Show the reach ring around where the turn began. */
  showReach(start: { x: number; y: number }, reach: number): void {
    this.ring.visible = true;
    this.ring.scale.set(reach, reach, 1);
    this.ring.position.set(start.x, this.y(start) + 0.02, start.y);
  }

  /** Hover footprint and dotted path from the mage. */
  showHover(from: { x: number; y: number }, to: { x: number; y: number } | null, walkable: boolean): void {
    if (!to) {
      this.marker.visible = false;
      this.dots.count = 0;
      return;
    }
    const color = walkable ? this.ok : this.bad;
    (this.marker.material as THREE.MeshBasicMaterial).color.copy(color);
    this.marker.position.set(to.x, this.y(to), to.y);
    this.marker.visible = true;
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const n = Math.min(40, Math.floor(len / 0.3));
    const m = new THREE.Matrix4();
    for (let k = 1; k < n; k++) {
      const p = { x: from.x + ((to.x - from.x) * k) / n, y: from.y + ((to.y - from.y) * k) / n };
      m.makeTranslation(p.x, this.y(p) + 0.03, p.y);
      this.dots.setMatrixAt(k - 1, m);
      this.dots.setColorAt(k - 1, color);
    }
    this.dots.count = Math.max(0, n - 1);
    this.dots.instanceMatrix.needsUpdate = true;
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
  }
}
