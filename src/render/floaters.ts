import * as THREE from 'three';
import type { CastEvent, Encounter } from '../engine/types';
import { vael } from '../engine/log';
import type { ArenaView } from './scene';

/**
 * Floating numbers over a mage when a hit lands: red for energy lost,
 * blue for ward strength worn off, and a flash when a ward breaks.
 */
export class Floaters {
  readonly root = document.createElement('div');
  private seen: Encounter | null = null;

  constructor(private readonly view: ArenaView, private readonly camera: () => THREE.Camera, private readonly canvas: HTMLCanvasElement) {
    this.root.className = 'floaters';
    document.body.append(this.root);
  }

  /** Call every frame; spawns numbers for the hits in each new state. */
  update(state: Encounter): void {
    if (state === this.seen) return;
    const first = this.seen === null;
    this.seen = state;
    if (first) return;
    const hits = state.events.filter((e): e is Extract<CastEvent, { type: 'hit' }> => e.type === 'hit');
    hits.forEach((h, k) => this.spawn(h, k));
  }

  private spawn(h: Extract<CastEvent, { type: 'hit' }>, k: number): void {
    const mage = this.view.mages.get(h.id);
    if (!mage) return;
    const v = new THREE.Vector3();
    mage.getWorldPosition(v);
    v.y += 1.9;
    v.project(this.camera());
    const rect = this.canvas.getBoundingClientRect();
    const x = rect.left + ((v.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - v.y) / 2) * rect.height;
    const box = document.createElement('div');
    box.className = 'floater';
    box.style.left = `${x}px`;
    box.style.top = `${y - k * 26}px`;
    const line = (text: string, cls: string) => {
      const d = document.createElement('div');
      d.className = cls;
      d.textContent = text;
      box.append(d);
    };
    if (h.broke) line('ward breaks!', 'f-break');
    if (h.ward > 0) line(`−${vael(h.ward)} ward`, 'f-ward');
    if (h.energy > 0) line(`−${vael(h.energy)}`, 'f-energy');
    if (!box.firstChild) return;
    this.root.append(box);
    window.setTimeout(() => box.remove(), 1900);
  }
}
