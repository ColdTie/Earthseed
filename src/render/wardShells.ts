import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import { WARDS } from '../data/wards';
import type { Encounter, WardType } from '../engine/types';
import { readableWards } from '../engine/scry';
import type { WorldChange } from '../world/changes';
import type { ArenaView } from './scene';

/** Shell colour by what the rule is about: solid things, heat and cold, or the body and the air. */
function shellColor(type: WardType): string {
  if (type === 'body' || type === 'wind') return PALETTE.wardBody;
  return WARDS[type].weight === 'elemental' ? PALETTE.wardElemental : PALETTE.wardObject;
}
const BASE_OPACITY = 0.13;

interface Shell {
  mesh: THREE.Mesh;
  flash: number;
  fade: number; // 1 = fully shown, falls to 0 after breaking
}

/**
 * Faint coloured shells for every ward on every mage. You can see which wards
 * a mage has, never how strong they are (spec 5). Hits flash; breaks fade out.
 */
export class WardShells {
  private readonly shells = new Map<string, Shell>();
  private readonly geometry = new THREE.IcosahedronGeometry(1, 1);

  /** Rules the observer cannot read (a mage in mist, spec 8.2) show as a pale, colourless shell. */
  constructor(private readonly view: ArenaView, private readonly observerId: string = 'player') {}

  trigger(changes: WorldChange[]): void {
    for (const c of changes) {
      if (c.type !== 'wardHit' && c.type !== 'wardBreak') continue;
      const s = this.shells.get(c.wardId);
      if (s) s.flash = 1;
    }
  }

  update(state: Encounter, dt: number): void {
    const live = new Set<string>();
    for (const c of state.casters) {
      const mage = this.view.mages.get(c.id);
      if (!mage) continue;
      const readable = new Set(readableWards(state, this.observerId, c.id).wards.map((w) => w.id));
      c.wards.forEach((w, k) => {
        live.add(w.id);
        let s = this.shells.get(w.id);
        if (!s) {
          const mesh = new THREE.Mesh(
            this.geometry,
            new THREE.MeshBasicMaterial({ color: shellColor(w.type), transparent: true, opacity: BASE_OPACITY, depthWrite: false, side: THREE.DoubleSide }),
          );
          const r = 0.62 + k * 0.09;
          mesh.scale.set(r, r * 1.35, r);
          mesh.position.y = 0.82;
          mesh.name = `ward-${w.id}`;
          mage.add(mesh);
          s = { mesh, flash: 0, fade: 1 };
          this.shells.set(w.id, s);
        }
        if (w.broken || c.knockedOut) s.fade = Math.max(0, s.fade - dt / 0.6);
        s.flash = Math.max(0, s.flash - dt / 0.45);
        const mat = s.mesh.material as THREE.MeshBasicMaterial;
        mat.color.set(readable.has(w.id) ? shellColor(w.type) : PALETTE.mist);
        mat.opacity = (BASE_OPACITY + s.flash * 0.45) * s.fade;
        s.mesh.visible = s.fade > 0;
      });
    }
    // A restart makes new wards; drop shells that no longer exist.
    for (const [id, s] of this.shells) {
      if (live.has(id)) continue;
      s.mesh.removeFromParent();
      this.shells.delete(id);
    }
  }
}
