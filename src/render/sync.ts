import type * as THREE from 'three';
import type { ArenaPhysics } from '../physics/world';

/** Copy physics poses onto prop meshes. Rendering only; never touches game state. */
export function syncProps(physics: ArenaPhysics, props: Map<string, THREE.Mesh>): void {
  for (const [id, mesh] of props) {
    const pose = physics.bodyPose(id);
    if (!pose) continue;
    mesh.position.set(pose.position.x, pose.position.y, pose.position.z);
    mesh.quaternion.set(pose.quaternion.x, pose.quaternion.y, pose.quaternion.z, pose.quaternion.w);
  }
}
