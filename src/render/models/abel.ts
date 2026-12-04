import * as THREE from 'three';
import { PALETTE as P } from '../../data/palette';
import { part } from '../geometry';
import { ball, boot, box, cone, face, hand, limb, trunk } from './parts';
import { ADULT, buildRig, CLOTH, dress, METAL, type Rig } from './rig';

export interface AbelModel {
  rig: Rig;
  /** The pendant gem: its glow tracks his strength. */
  gem: THREE.Mesh;
  gemLight: THREE.PointLight;
  /** Where a held branch attaches. */
  grip: THREE.Group;
}

const LEAN = { ...ADULT, shoulderWidth: 0.19, hipWidth: 0.095 };

/** Tousled, jaw-length chestnut hair, swept across the brow, behind the pointed ears. */
function hair(): THREE.BufferGeometry[] {
  const H = P.abelHair;
  const L = P.abelHairLight;
  const cy = 0.12;
  const g: THREE.BufferGeometry[] = [
    // Crown: a cap over the top and back of the skull, clear of the face.
    ball(0.118, H, [0, cy + 0.045, -0.028], [1.0, 0.86, 1.0], 1),
    // Back of the head down to the nape.
    ball(0.1, H, [0, cy - 0.025, -0.06], [1.06, 1.05, 0.78], 1),
  ];
  // Fringe: strands swept toward his right, lying over the top of the brow.
  const fringe: [number, number, number, number][] = [
    [0.065, 0.075, 0.08, -0.9],
    [0.025, 0.085, 0.088, -1.05],
    [-0.02, 0.08, 0.09, -1.2],
    [-0.062, 0.062, 0.08, -1.35],
  ];
  fringe.forEach(([x, y, z, rz], i) =>
    g.push(cone(0.03, 0.1, i % 2 ? L : H, [x, cy + y, z], [0.35, 0, rz], 4, [1, 1, 0.45])),
  );
  // Side locks to the jaw, in front of and behind the ears.
  for (const s of [1, -1]) {
    g.push(cone(0.026, 0.13, H, [s * 0.1, cy - 0.025, 0.04], [0.15, 0, s * 0.1], 4, [0.7, 1, 0.7]));
    g.push(cone(0.034, 0.15, L, [s * 0.088, cy - 0.04, -0.06], [-0.2, 0, s * 0.2], 4, [0.8, 1, 0.9]));
  }
  // A few untidy tufts on the crown, swept back.
  const tufts: [number, number, number, number, number][] = [
    [0.035, 0.125, -0.03, -1.0, -0.35],
    [-0.035, 0.13, -0.02, -0.9, 0.4],
    [0.0, 0.1, -0.1, -1.6, 0.0],
  ];
  tufts.forEach(([x, y, z, rx, rz], i) => g.push(cone(0.03, 0.075, i % 2 ? H : L, [x, cy + y, z], [rx, 0, rz], 4)));
  return g;
}

/**
 * Abel: eighteen, half-elf, a farm boy who looks like a mage in the making. No pointed hat,
 * no staff: a deep-teal hooded mantle over a moss tunic, a satchel, wrapped boots,
 * and a large teal gem on a cord that glows with his strength.
 */
export function buildAbel(): AbelModel {
  const rig = buildRig(LEAN);
  const j = rig.joints;
  const p = rig.p;

  // Head.
  dress(j.head, [...face({ skin: P.skinAbel, eye: P.eyeAbel, brow: P.abelHair, lip: P.lip, elfEars: true, jaw: 0.92 }), ...hair()], CLOTH, 'abel-head');

  // Neck, with the hood bunched behind it and the gem's cord.
  dress(j.neck, [
    limb(0.045, 0.05, 0.08, P.skinAbel, { y: 0.07 }),
    // Hood lying folded on the shoulders behind the neck.
    ball(0.09, P.abelMantle, [0, 0.0, -0.09], [1.5, 0.75, 0.9], 1),
    ball(0.06, P.abelMantleInner, [0, 0.03, -0.075], [1.5, 0.7, 0.8], 1),
  ]);

  // Chest: shirt at the open collar, tunic, the mantle's capelet and its back panel.
  const T = p.chest;
  dress(j.chest, [
    trunk(0.125, 0.165, T, P.abelTunic, { depth: 0.72 }),
    // Open collar: a wedge of linen shirt.
    cone(0.05, 0.12, P.abelShirt, [0, T - 0.05, 0.1], [Math.PI, 0, 0], 3, [1, 1, 0.4]),
    box(0.012, 0.16, 0.01, P.abelTunicTrim, [0.035, T - 0.08, 0.118], [0, 0, 0.3]),
    box(0.012, 0.16, 0.01, P.abelTunicTrim, [-0.035, T - 0.08, 0.118], [0, 0, -0.3]),
    // Capelet over the shoulders: an open frustum, front cut away by the collar.
    trunk(0.235, 0.1, 0.13, P.abelMantle, { y: T - 0.09, depth: 0.8, segs: 10, open: true }),
    trunk(0.225, 0.1, 0.125, P.abelMantleInner, { y: T - 0.095, depth: 0.76, segs: 10, open: true }),
    // Back panel of the mantle, falling to the backs of the knees.
    box(0.36, 0.72, 0.025, P.abelMantle, [0, T - 0.42, -0.135], [-0.08, 0, 0]),
    box(0.3, 0.06, 0.03, P.abelMantleInner, [0, T - 0.8, -0.165], [-0.08, 0, 0]),
    // Satchel strap from his right shoulder across to the left hip.
    box(0.035, 0.5, 0.012, P.leather, [0.0, T - 0.2, 0.118], [0, 0, 0.62]),
    box(0.035, 0.5, 0.012, P.leather, [0.0, T - 0.2, -0.123], [0, 0, -0.62]),
    // Cord of the pendant.
    box(0.008, 0.2, 0.008, P.leatherDark, [0.032, T - 0.1, 0.13], [0.12, 0, 0.3]),
    box(0.008, 0.2, 0.008, P.leatherDark, [-0.032, T - 0.1, 0.13], [0.12, 0, -0.3]),
  ]);
  // The setting of the gem, in brass.
  dress(j.chest, [part(new THREE.TorusGeometry(0.046, 0.01, 4, 8), P.gemSetting, { position: [0, T - 0.2, 0.128] })], METAL);

  const gemMat = new THREE.MeshStandardMaterial({
    color: P.gem,
    emissive: P.gem,
    emissiveIntensity: 1.4,
    flatShading: true,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemMat);
  gem.scale.set(0.85, 1.2, 0.6);
  gem.position.set(0, T - 0.2, 0.14);
  gem.name = 'abel-gem';
  j.chest.add(gem);
  const gemLight = new THREE.PointLight(P.gem, 0.3, 1.4, 2);
  gemLight.position.set(0, T - 0.3, 0.45);
  j.chest.add(gemLight);

  // Hips: belt, buckle, the tunic's skirt with its trim, and the satchel at the left hip.
  dress(j.hips, [
    limb(0.13, 0.135, 0.05, P.leather, { y: 0.03, depth: 0.74 }),
    limb(0.14, 0.19, 0.26, P.abelTunic, { y: -0.01, depth: 0.74, segs: 10 }),
    limb(0.19, 0.195, 0.03, P.abelTunicTrim, { y: -0.26, depth: 0.74, segs: 10 }),
    box(0.15, 0.13, 0.06, P.leather, [0.17, -0.06, 0.02], [0, 0.2, 0.05]),
    box(0.15, 0.05, 0.065, P.leatherDark, [0.17, 0.0, 0.02], [0, 0.2, 0.05]),
  ]);
  dress(j.hips, [box(0.04, 0.035, 0.015, P.buckle, [0, 0.005, 0.1])], METAL);

  // Arms: linen sleeves, leather bracers, bare hands.
  for (const side of [1, -1] as const) {
    const sh = side === 1 ? j.shoulderL : j.shoulderR;
    const el = side === 1 ? j.elbowL : j.elbowR;
    const hd = side === 1 ? j.handL : j.handR;
    dress(sh, [ball(0.058, P.abelShirt, [0, -0.02, 0]), limb(0.05, 0.043, p.upperArm, P.abelShirt)]);
    dress(el, [
      limb(0.042, 0.036, p.forearm * 0.4, P.abelShirt),
      limb(0.04, 0.034, p.forearm * 0.6, P.leather, { y: -p.forearm * 0.4 }),
      limb(0.042, 0.042, 0.02, P.leatherDark, { y: -p.forearm * 0.4 }),
    ]);
    dress(hd, hand(P.skinAbel, side));
  }

  // Legs: trousers, then boots with pale cloth wraps.
  for (const side of [1, -1] as const) {
    const hp = side === 1 ? j.hipL : j.hipR;
    const kn = side === 1 ? j.kneeL : j.kneeR;
    const ft = side === 1 ? j.footL : j.footR;
    dress(hp, [limb(0.068, 0.052, p.thigh, P.abelTrousers)]);
    dress(kn, [
      limb(0.05, 0.044, p.shin * 0.45, P.abelTrousers),
      limb(0.05, 0.056, p.shin * 0.55, P.abelBoot, { y: -p.shin * 0.45 }),
      limb(0.054, 0.054, 0.025, P.abelWrap, { y: -p.shin * 0.55 }),
      limb(0.056, 0.056, 0.025, P.abelWrap, { y: -p.shin * 0.75 }),
    ]);
    dress(ft, boot(P.abelBoot, P.leatherDark));
  }

  const grip = new THREE.Group();
  grip.position.set(0, -0.05, 0.01);
  j.handR.add(grip);

  rig.root.name = 'abel';
  return { rig, gem, gemLight, grip };
}

/** Set the gem's glow from a strength share in [0, 1], with a pulse. */
export function setGemGlow(m: AbelModel, share: number, time: number, flare = 0): void {
  const pulse = 0.85 + 0.15 * Math.sin(time * 2.4);
  const s = Math.max(0, Math.min(1, share));
  const mat = m.gem.material as THREE.MeshStandardMaterial;
  mat.emissiveIntensity = (0.3 + 1.2 * s) * pulse + flare * 3;
  m.gemLight.intensity = (0.05 + 0.3 * s) * pulse + flare * 3;
}

