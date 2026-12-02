import * as THREE from 'three';
import type { ScreenCandidate } from '../ui/picking';
import type { ArenaView } from './scene';

/** Screen positions of candidate meshes, for click picking. Reads the scene only. */
export function projectCandidates(
  view: ArenaView,
  camera: THREE.Camera,
  canvas: HTMLCanvasElement,
  targets: readonly string[],
  aims: readonly string[],
): ScreenCandidate[] {
  const rect = canvas.getBoundingClientRect();
  const out: ScreenCandidate[] = [];
  const v = new THREE.Vector3();
  const add = (id: string, role: 'target' | 'aim') => {
    const mesh = view.allProps.get(id) ?? view.mages.get(id);
    if (!mesh || !mesh.visible) return;
    mesh.getWorldPosition(v);
    if (view.mages.has(id)) v.y += 0.8; // aim at the body, not the feet
    v.project(camera);
    out.push({ id, role, x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height });
  };
  for (const id of targets) add(id, 'target');
  for (const id of aims) if (!targets.includes(id)) add(id, 'aim');
  return out;
}
