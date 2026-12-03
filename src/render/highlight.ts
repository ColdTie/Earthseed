import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import { TUNING } from '../data/tuning';
import type { ArenaView } from './scene';

export interface HighlightState {
  active: boolean;
  targets: string[]; // teal
  aims: string[]; // amber
  chosen: string[]; // stronger shell
  /** The candidate under the mouse: lit as if chosen. */
  hover?: string | null;
  /** Fires paying for the spell (orange). */
  sources?: string[];
}

/**
 * Targeting highlights: dims the scene lights and wraps candidates in an
 * additive shell. Reads UI state only; never changes game state.
 */
export class Highlighter {
  private readonly shells = new Map<string, THREE.Mesh>();
  private readonly lights: { light: THREE.Light; base: number }[] = [];
  private readonly teal = new THREE.Color(PALETTE.target);
  private readonly amber = new THREE.Color(PALETTE.verb);
  private readonly fire = new THREE.Color(PALETTE.fuelFlow);

  constructor(private readonly view: ArenaView) {
    view.scene.traverse((o) => {
      const l = o as THREE.Light;
      if (l.isLight) this.lights.push({ light: l, base: l.intensity });
    });
  }

  private meshFor(id: string): THREE.Mesh | null {
    return this.view.allProps.get(id) ?? this.view.mages.get(id) ?? null;
  }

  private shell(id: string): THREE.Mesh | null {
    const existing = this.shells.get(id);
    if (existing) return existing;
    const host = this.meshFor(id);
    if (!host) return null;
    // Flat things (grass, the river's surface) are seen from above: light their top.
    const flat = /^(grass|river)-/.test(id);
    const shell = new THREE.Mesh(
      host.geometry,
      new THREE.MeshBasicMaterial({ side: flat ? THREE.DoubleSide : THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    if (flat) shell.position.y = 0.04;
    shell.name = `shell-${id}`;
    shell.visible = false;
    host.add(shell);
    this.shells.set(id, shell);
    return shell;
  }

  update(s: HighlightState, time: number): void {
    const dim = s.active ? TUNING.ui.dimFactor : 1;
    for (const { light, base } of this.lights) light.intensity = base * dim;

    const on = new Map<string, 'target' | 'aim' | 'source'>();
    if (s.active) {
      for (const id of s.targets) on.set(id, 'target');
      for (const id of s.aims) if (!on.has(id)) on.set(id, 'aim');
      for (const id of s.sources ?? []) on.set(id, 'source');
    }
    for (const [id, shell] of this.shells) if (!on.has(id)) shell.visible = false;
    const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * 0.8);
    for (const [id, role] of on) {
      const shell = this.shell(id);
      if (!shell) continue;
      const chosen = s.chosen.includes(id) || s.hover === id;
      const mat = shell.material as THREE.MeshBasicMaterial;
      mat.color.copy(role === 'target' ? this.teal : role === 'source' ? this.fire : this.amber);
      mat.opacity = chosen ? 0.95 : 0.35 + 0.25 * pulse;
      const k = chosen ? 1.22 : 1.12;
      shell.scale.set(k, k, k);
      shell.visible = true;
    }
  }
}
