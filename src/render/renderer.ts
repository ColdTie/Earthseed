import * as THREE from 'three';
import { LOOK } from '../data/look';

/**
 * Settings to try in turn: the full look first, then plainer ones that more devices can open.
 * No preserveDrawingBuffer: nothing reads the canvas back, and keeping a copy of every frame costs memory.
 */
const ATTEMPTS: THREE.WebGLRendererParameters[] = [
  { antialias: true, alpha: true },
  { antialias: false, alpha: true },
  { antialias: false, alpha: true, powerPreference: 'low-power' },
];

/** Pixel ratio for a canvas of this CSS size: as sharp as the screen allows, within the pixel budget. */
export function pixelRatioFor(width: number, height: number, deviceRatio: number): number {
  const { maxPixelRatio, pixelBudget } = LOOK.render;
  const wanted = Math.min(deviceRatio || 1, maxPixelRatio);
  const area = Math.max(1, width * height);
  return Math.max(1, Math.min(wanted, Math.sqrt(pixelBudget / area)));
}

/** Size the drawing buffer to the container. */
export function fitRenderer(renderer: THREE.WebGLRenderer, container: HTMLElement): void {
  const w = container.clientWidth;
  const h = container.clientHeight;
  renderer.setPixelRatio(pixelRatioFor(w, h, window.devicePixelRatio));
  renderer.setSize(w, h);
}

/**
 * WebGL renderer with soft shadows on a transparent canvas (the page's cream shows until the backdrop
 * draws). Throws only if no settings at all can open WebGL; the caller then shows why.
 */
export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  let renderer: THREE.WebGLRenderer | null = null;
  let failure: unknown = null;
  // The browser's own reason, when it gives one (for example, 3D blocked after graphics faults).
  let reason = '';
  for (const settings of ATTEMPTS) {
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.addEventListener('webglcontextcreationerror', (e) => {
      reason = (e as WebGLContextEvent).statusMessage || reason;
    });
    try {
      renderer = new THREE.WebGLRenderer({ ...settings, canvas });
      break;
    } catch (err) {
      failure = err;
    }
  }
  if (!renderer) {
    const msg = failure instanceof Error ? failure.message : 'WebGL could not start';
    throw new Error(reason ? `${msg} ${reason}` : msg);
  }
  fitRenderer(renderer, container);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LOOK.light.exposure;
  container.append(renderer.domElement);
  return renderer;
}
