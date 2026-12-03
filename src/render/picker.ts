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

const raycaster = new THREE.Raycaster();

/** Where on the ground (or the bridge) the pointer is, in tile coordinates. */
export function groundPoint(view: ArenaView, camera: THREE.Camera, canvas: HTMLCanvasElement, clientX: number, clientY: number): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const targets: THREE.Object3D[] = [];
  view.scene.traverse((o) => {
    if (o.name === 'ground' || o.name === 'bridge' || o.name === 'water' || o.name.startsWith('puddle')) if (o.visible) targets.push(o);
  });
  // Walkable surfaces face up; bridge rails and posts don't count.
  const hit = raycaster.intersectObjects(targets, false).find((h) => {
    const n = h.face?.normal.clone().transformDirection(h.object.matrixWorld);
    if (n && n.y <= 0.7) return false;
    // On the bridge, only the deck counts (not the top of a rail).
    const deck = h.object.userData.deckTop as number | undefined;
    return deck === undefined || h.point.y <= deck + 0.08;
  });
  return hit ? { x: hit.point.x, y: hit.point.z } : null;
}
