import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VILLAGE } from '../../src/data/arenas/village';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { createEncounter } from '../../src/engine';
import { buildTerrain } from '../../src/world/layout';
import { buildScene } from '../../src/render/scene';
import { propGeometry } from '../../src/render/models/actors';
import { CameraRig } from '../../src/render/camera';

const terrain = buildTerrain(VILLAGE);
const view = buildScene(VILLAGE, terrain, createEncounter(SAMPLE_ENCOUNTER));

describe('scene', () => {
  it('stays well under the draw-call budget', () => {
    expect(view.drawables()).toBeLessThan(150);
  });
  it('draws trees with one instanced mesh per type', () => {
    const trees = view.scene.children.filter((o) => o.name.startsWith('trees-'));
    expect(trees.map((o) => o.name).sort()).toEqual(['trees-pine']);
    for (const t of trees) expect((t as THREE.InstancedMesh).isInstancedMesh).toBe(true);
    const pines = trees.find((o) => o.name === 'trees-pine') as THREE.InstancedMesh;
    expect(pines.count).toBe(VILLAGE.trees.filter((t) => t.type === 'pine').length);
  });
  it('uses flat-shaded materials everywhere', () => {
    view.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m) expect(m.flatShading).toBe(true);
    });
  });
  it('has a mesh for every prop and every mage', () => {
    for (const p of VILLAGE.props) expect(view.scene.getObjectByName(p.id)).toBeTruthy();
    for (const c of SAMPLE_ENCOUNTER.casters) expect(view.mages.has(c.id)).toBe(true);
  });
  it('builds valid geometry for every prop shape', () => {
    for (const p of VILLAGE.props.filter((x) => x.shape !== 'bridge')) {
      const g = propGeometry(p);
      expect(g.attributes.position!.count).toBeGreaterThan(0);
      expect(g.attributes.color).toBeTruthy();
      g.computeBoundingBox();
      for (const v of [g.boundingBox!.min, g.boundingBox!.max]) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
    }
  });
  it('rocks look the same every time (seeded by id)', () => {
    const rock = VILLAGE.props.find((p) => p.id === 'rock-1')!;
    expect(Array.from(propGeometry(rock).attributes.position!.array)).toEqual(Array.from(propGeometry(rock).attributes.position!.array));
  });
});

describe('camera rig', () => {
  it('eases a quarter turn and finishes exactly on the step', () => {
    const rig = new CameraRig(view.bounds);
    const start = rig.currentYaw;
    rig.rotate(1);
    rig.update(0.1, 16 / 9);
    expect(rig.currentYaw).toBeGreaterThan(start);
    expect(rig.currentYaw).toBeLessThan(start + Math.PI / 2);
    rig.update(5, 16 / 9);
    expect(rig.currentYaw).toBeCloseTo(start + Math.PI / 2);
  });
  it('clamps zoom', () => {
    const rig = new CameraRig(view.bounds);
    for (let k = 0; k < 50; k++) rig.zoomBy(2);
    expect(rig.zoom).toBeLessThanOrEqual(3);
    for (let k = 0; k < 50; k++) rig.zoomBy(0.5);
    expect(rig.zoom).toBeGreaterThanOrEqual(0.7);
  });
});
