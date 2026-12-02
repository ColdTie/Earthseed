import * as THREE from 'three';
import { PALETTE } from '../data/palette';
import type { Encounter } from '../engine/types';
import { glowIntensity, guardDim } from '../ui/energyMath';
import { baseGuard } from '../engine/passives';

interface MageGlow {
  halo: THREE.Sprite;
  ring: THREE.Mesh;
}

function haloTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Body glow: a soft halo plus a ground ring on each mage, brightness from energy. Reads state only. */
export class GlowLayer {
  private readonly glows = new Map<string, MageGlow>();
  readonly group = new THREE.Group();

  constructor(mages: Map<string, THREE.Object3D>) {
    const tex = haloTexture();
    for (const [id, mage] of mages) {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, color: PALETTE.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      }));
      halo.position.set(0, 0.85, 0);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.62, 24),
        new THREE.MeshBasicMaterial({ color: PALETTE.glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      mage.add(halo, ring);
      this.glows.set(id, { halo, ring });
    }
  }

  update(state: Encounter, time: number, visible: boolean, preview: { casterId: string; drop: number } | null): void {
    for (const c of state.casters) {
      const g = this.glows.get(c.id);
      if (!g) continue;
      const drop = preview && preview.casterId === c.id ? preview.drop : 0;
      const dim = c.side === 'enemy' ? guardDim(baseGuard(c)) : 1;
      const i = c.knockedOut ? 0 : glowIntensity(c.energy, c.maxEnergy, time + c.id.length, drop) * dim;
      const show = visible && i > 0;
      g.halo.visible = show;
      g.ring.visible = show;
      if (!show) continue;
      const s = 1.2 + i * 0.9;
      g.halo.scale.set(s, s * 1.3, 1);
      (g.halo.material as THREE.SpriteMaterial).opacity = Math.min(1, 0.25 + i * 0.35);
      (g.ring.material as THREE.MeshBasicMaterial).opacity = Math.min(0.9, i * 0.45);
    }
  }
}
