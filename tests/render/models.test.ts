import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { asleep, held, idle, rise, slump } from '../../src/render/anim';
import { buildAbel } from '../../src/render/models/abel';
import { buildFamily, buildLantern, buildMage, buildSoldier } from '../../src/render/models/people';
import { setPose, type Rig } from '../../src/render/models/rig';

function bounds(rig: Rig): THREE.Box3 {
  rig.root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(rig.root);
}

describe('figures', () => {
  it('Abel stands on the ground at about 1.75 m, with the gem on his chest', () => {
    const a = buildAbel();
    setPose(a.rig, idle('abel', 0));
    const b = bounds(a.rig);
    expect(b.min.y).toBeGreaterThan(-0.03);
    expect(b.min.y).toBeLessThan(0.03);
    expect(b.max.y).toBeGreaterThan(1.7);
    expect(b.max.y).toBeLessThan(1.9);
    const gem = new THREE.Vector3();
    a.gem.getWorldPosition(gem);
    expect(gem.y).toBeGreaterThan(1.1);
    expect(gem.y).toBeLessThan(1.45);
    expect(gem.z).toBeGreaterThan(0.1); // in front, facing +z
  });

  it('soldiers and family stand on the ground too, Mira the smallest', () => {
    const heights: Record<string, number> = {};
    for (const [name, rig] of [
      ['sergeant', buildSoldier('sergeant').rig],
      ['spearman', buildSoldier('spearman').rig],
      ['father', buildFamily('father')],
      ['mother', buildFamily('mother')],
      ['sister', buildFamily('sister')],
    ] as const) {
      setPose(rig, idle('abel', 0));
      const b = bounds(rig);
      expect(b.min.y, name).toBeGreaterThan(-0.04);
      expect(b.min.y, name).toBeLessThan(0.04);
      heights[name] = b.max.y;
    }
    expect(heights.sister).toBeLessThan(heights.mother!);
    expect(heights.mother).toBeLessThan(heights.father!);
  });

  it('the mage stands like a man, not a wizard: no hat above his head, nothing reaching past it', () => {
    const rig = buildMage();
    setPose(rig, idle('mage', 0));
    const b = bounds(rig);
    expect(b.min.y).toBeGreaterThan(-0.04);
    expect(b.min.y).toBeLessThan(0.04);
    expect(b.max.y).toBeGreaterThan(1.7);
    expect(b.max.y).toBeLessThan(1.85);
  });

  it('the lantern hangs below the hand that holds it, with its own light', () => {
    const l = buildLantern();
    const b = new THREE.Box3().setFromObject(l.group);
    expect(b.max.y).toBeLessThan(0.05);
    expect(b.min.y).toBeLessThan(-0.15);
    expect(l.light.intensity).toBeGreaterThan(0);
  });

  it('asleep he lies along the ground, centred on his spot, and rises back to his feet', () => {
    const a = buildAbel();
    setPose(a.rig, asleep(0));
    const lying = bounds(a.rig);
    expect(lying.max.y).toBeLessThan(0.5);
    expect(lying.max.z - lying.min.z).toBeGreaterThan(1.4);
    expect(Math.abs((lying.max.z + lying.min.z) / 2)).toBeLessThan(0.35);
    setPose(a.rig, rise(1, 'abel'));
    const standing = bounds(a.rig);
    expect(standing.max.y).toBeGreaterThan(1.7);
  });

  it('held by the gem, the mage presses his hands to his head and stays on his feet', () => {
    const rig = buildMage();
    for (const t of [0, 0.37, 1.9]) {
      setPose(rig, held(t));
      const b = bounds(rig);
      expect(b.min.y).toBeGreaterThan(-0.05);
      expect(b.min.y).toBeLessThan(0.05);
      const head = rig.joints.head.getWorldPosition(new THREE.Vector3());
      for (const hand of [rig.joints.handL, rig.joints.handR]) {
        const h = hand.getWorldPosition(new THREE.Vector3());
        expect(h.distanceTo(head)).toBeLessThan(0.4);
        expect(h.y).toBeGreaterThan(head.y - 0.1);
      }
    }
  });

  it('put to sleep, the young soldier sinks from standing to lying on the ground', () => {
    const { rig, weapon } = buildSoldier('spearman');
    // He lays his spear down beside him as he goes.
    weapon.removeFromParent();
    setPose(rig, slump(0, 'soldierLantern'));
    expect(bounds(rig).max.y).toBeGreaterThan(1.6);
    setPose(rig, slump(1, 'soldierLantern'));
    const lying = bounds(rig);
    // Low on the ground; his kettle helm's brim stands a little higher than a bare head would.
    expect(lying.max.y).toBeLessThan(0.6);
    expect(lying.min.y).toBeGreaterThan(-0.1);
  });
});
