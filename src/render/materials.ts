import * as THREE from 'three';
import { PALETTE } from '../data/palette';

let cache: ReturnType<typeof create> | null = null;

function create() {
  return {
    /** Shared flat-shaded material; colour comes from vertex colours. */
    flat: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 }),
    /** Instanced decoration: white base tinted per instance. */
    instanced: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 }),
    water: new THREE.MeshStandardMaterial({
      color: PALETTE.water,
      flatShading: true,
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
    }),
  };
}

export function materials() {
  cache ??= create();
  return cache;
}
