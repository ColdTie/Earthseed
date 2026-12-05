import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { asleep, idle, rise } from '../../src/render/anim';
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
});
