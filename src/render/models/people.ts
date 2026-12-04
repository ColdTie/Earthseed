import * as THREE from 'three';
import { PALETTE as P } from '../../data/palette';
import { merge, part } from '../geometry';
import { ball, boot, box, cone, face, hand, limb, trunk } from './parts';
import { ADULT, buildRig, CLOTH, dress, METAL, type Proportions, type Rig } from './rig';

export type SoldierStyle = 'rearguard' | 'sergeant' | 'spearman';

/** A hand-held weapon: points along +z of the hand when the arm hangs, so a raised arm raises it. */
function sword(): THREE.Group {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(
    merge([
      box(0.045, 0.012, 0.7, P.blade, [0, 0, 0.42]),
      cone(0.0225, 0.07, P.blade, [0, 0, 0.805], [Math.PI / 2, 0, 0], 4, [1, 1, 0.3]),
      box(0.2, 0.025, 0.03, P.helmDark, [0, 0, 0.06]),
      ball(0.025, P.helmDark, [0, 0, -0.07]),
    ]),
    METAL,
  );
  const grip = new THREE.Mesh(merge([limb(0.017, 0.017, 0.12, P.hilt, { y: 0.06 })]), CLOTH);
  grip.rotation.x = Math.PI / 2;
  blade.castShadow = grip.castShadow = true;
  g.add(blade, grip);
  return g;
}

function spear(): THREE.Group {
  const g = new THREE.Group();
  // Built standing along +y, then laid along +z.
  const shaft = new THREE.Mesh(merge([limb(0.018, 0.018, 1.9, P.woodLight, { y: 1.45 })]), CLOTH);
  const head = new THREE.Mesh(merge([cone(0.035, 0.2, P.blade, [0, 1.55, 0], [0, 0, 0], 4, [1, 1, 0.35])]), METAL);
  shaft.rotation.x = head.rotation.x = Math.PI / 2;
  shaft.castShadow = head.castShadow = true;
  g.add(shaft, head);
  return g;
}


/**
 * A soldier: kettle helm over a mail coif, padded coat under a faded crimson tabard, boots.
 * The sergeant has a beard and a crest; the young soldier carries a spear.
 */
export function buildSoldier(style: SoldierStyle): { rig: Rig; weapon: THREE.Group } {
  const prop: Proportions = { ...ADULT, shoulderWidth: style === 'sergeant' ? 0.215 : 0.205, hipWidth: 0.105, scale: style === 'spearman' ? 0.97 : 1.02 };
  const rig = buildRig(prop);
  const j = rig.joints;
  const p = rig.p;
  const skin = style === 'spearman' ? P.skinFair : P.skinWeathered;

  const head = face({ skin, eye: P.eye, brow: P.helmDark, jaw: 1.1 });
  // Mail coif framing the face, kettle helm with a wide brim.
  head.push(ball(0.122, P.mail, [0, 0.105, -0.03], [1.05, 1.05, 1.0], 1));
  if (style === 'sergeant') {
    head.push(ball(0.07, P.fatherHair, [0, 0.05, 0.065], [1.2, 0.9, 0.7], 1));
    head.push(box(0.06, 0.014, 0.02, P.fatherHair, [0, 0.085, 0.108]));
  }
  dress(j.head, head);
  const helm: THREE.BufferGeometry[] = [
    part(new THREE.SphereGeometry(0.125, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), P.helm, { position: [0, 0.165, -0.005], scale: [1, 0.95, 1.02] }),
    part(new THREE.CylinderGeometry(0.19, 0.2, 0.018, 12), P.helmDark, { position: [0, 0.17, -0.005] }),
    box(0.02, 0.04, 0.24, P.helmDark, [0, 0.285, -0.005]),
  ];
  dress(j.head, helm, METAL);
  if (style === 'sergeant') dress(j.head, [box(0.025, 0.07, 0.2, P.tabard, [0, 0.33, -0.02])]);

  dress(j.neck, [limb(0.07, 0.085, 0.1, P.mail, { y: 0.08 })], METAL);

  const T = p.chest;
  dress(j.chest, [
    trunk(0.135, 0.175, T, P.gambeson, { depth: 0.75 }),
    // Quilting.
    ...[0.08, 0.16, 0.24].map((y) => limb(0.15 + y * 0.08, 0.15 + y * 0.08, 0.012, '#9f8c70', { y: y + 0.006, depth: 0.76 })),
    // Tabard front and back with the company mark.
    box(0.25, T + 0.02, 0.02, P.tabard, [0, T / 2, 0.132]),
    box(0.25, T + 0.02, 0.02, P.tabard, [0, T / 2, -0.132]),
    box(0.07, 0.07, 0.012, P.tabardMark, [0, T * 0.58, 0.145], [0, 0, Math.PI / 4]),
    // Shoulder pads.
    ball(0.075, P.gambeson, [p.shoulderWidth - 0.02, T - 0.02, 0], [1.1, 0.8, 1]),
    ball(0.075, P.gambeson, [-p.shoulderWidth + 0.02, T - 0.02, 0], [1.1, 0.8, 1]),
  ]);
  dress(j.hips, [
    limb(0.14, 0.145, 0.05, P.leatherDark, { y: 0.03, depth: 0.76 }),
    limb(0.145, 0.19, 0.24, P.gambeson, { y: -0.01, depth: 0.76, segs: 10 }),
    box(0.22, 0.32, 0.02, P.tabardDark, [0, -0.15, 0.142]),
    box(0.22, 0.32, 0.02, P.tabardDark, [0, -0.15, -0.142]),
    // Scabbard at the left hip.
    box(0.05, 0.5, 0.03, P.leatherDark, [0.17, -0.23, -0.04], [0.35, 0, 0.1]),
  ]);
  dress(j.hips, [box(0.04, 0.035, 0.015, P.helm, [0, 0.005, 0.105])], METAL);

  for (const side of [1, -1] as const) {
    const sh = side === 1 ? j.shoulderL : j.shoulderR;
    const el = side === 1 ? j.elbowL : j.elbowR;
    const hd = side === 1 ? j.handL : j.handR;
    dress(sh, [limb(0.055, 0.05, p.upperArm, P.gambeson)]);
    dress(el, [limb(0.048, 0.042, p.forearm * 0.55, P.gambeson), limb(0.045, 0.04, p.forearm * 0.45, P.leatherDark, { y: -p.forearm * 0.55 })]);
    dress(hd, hand(P.leatherDark, side, 1.1));
    const hp = side === 1 ? j.hipL : j.hipR;
    const kn = side === 1 ? j.kneeL : j.kneeR;
    const ft = side === 1 ? j.footL : j.footR;
    dress(hp, [limb(0.072, 0.056, p.thigh, P.soldierTrousers)]);
    dress(kn, [limb(0.055, 0.047, p.shin * 0.3, P.soldierTrousers), limb(0.058, 0.058, p.shin * 0.7, P.soldierBoot, { y: -p.shin * 0.3 })]);
    dress(ft, boot(P.soldierBoot, '#2a221b'));
  }

  const weapon = style === 'spearman' ? spear() : sword();
  weapon.position.set(0, -0.05, 0.01);
  if (style === 'spearman') weapon.position.z = -0.4;
  j.handR.add(weapon);
  rig.root.name = style;
  return { rig, weapon };
}

export type FamilyRole = 'father' | 'mother' | 'sister';

/** Abel's family: a broad bearded father, a mother in a headscarf and apron, and his younger sister Mira. */
export function buildFamily(role: FamilyRole): Rig {
  const prop: Proportions =
    role === 'father' ? { ...ADULT, shoulderWidth: 0.22, hipWidth: 0.11, scale: 1.03 }
    : role === 'mother' ? { ...ADULT, shoulderWidth: 0.18, hipWidth: 0.1, scale: 0.95 }
    : { ...ADULT, shoulderWidth: 0.165, hipWidth: 0.09, scale: 0.82 };
  const rig = buildRig(prop);
  const j = rig.joints;
  const p = rig.p;
  const skin = role === 'father' ? P.skinWeathered : P.skinFair;
  const hairCol = role === 'father' ? P.fatherHair : role === 'mother' ? P.motherHair : P.sisterHair;
  const top = role === 'father' ? P.fatherTunic : role === 'mother' ? P.motherDress : P.sisterDress;

  const head = face({ skin, eye: P.eye, brow: hairCol, lip: role === 'father' ? undefined : P.lip, size: role === 'sister' ? 1.08 : 1 });
  if (role === 'father') {
    head.push(ball(0.112, hairCol, [0, 0.15, -0.02], [1.02, 0.75, 1.05], 1));
    head.push(ball(0.075, hairCol, [0, 0.05, 0.06], [1.25, 1.0, 0.75], 1)); // beard
    head.push(cone(0.06, 0.08, hairCol, [0, 0.0, 0.09], [Math.PI + 0.3, 0, 0], 5));
  } else if (role === 'mother') {
    head.push(ball(0.116, hairCol, [0, 0.14, -0.02], [1.02, 0.95, 1.05], 1));
    // Headscarf over the crown and a bun behind.
    head.push(part(new THREE.SphereGeometry(0.128, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), P.motherScarf, { position: [0, 0.15, -0.015], rotation: [-0.35, 0, 0] }));
    head.push(ball(0.05, hairCol, [0, 0.1, -0.13]));
  } else {
    head.push(ball(0.118, hairCol, [0, 0.14, -0.015], [1.02, 0.98, 1.06], 1));
    head.push(cone(0.045, 0.09, hairCol, [0.03, 0.2, 0.08], [0.9, 0, -0.6], 4, [1, 1, 0.5]));
    // A long braid down her back.
    for (let i = 0; i < 5; i++) head.push(ball(0.032 - i * 0.003, hairCol, [0, 0.04 - i * 0.065, -0.12 - i * 0.008], [1, 1.2, 1]));
  }
  dress(j.head, head);
  dress(j.neck, [limb(0.045, 0.05, 0.08, skin, { y: 0.07 })]);

  const T = p.chest;
  const chest = [trunk(0.13, 0.165, T, top, { depth: 0.74 })];
  if (role === 'mother') chest.push(box(0.2, 0.18, 0.02, P.motherApron, [0, 0.06, 0.125]));
  if (role === 'father') chest.push(box(0.2, 0.03, 0.02, P.leather, [0, T - 0.03, 0.125], [0, 0, 0.6]));
  dress(j.chest, chest);

  if (role === 'father') {
    dress(j.hips, [limb(0.135, 0.14, 0.05, P.leather, { y: 0.03, depth: 0.75 }), limb(0.14, 0.18, 0.24, top, { y: -0.01, depth: 0.75 })]);
  } else {
    // A long skirt to the ankles; the legs are hidden inside it.
    dress(j.hips, [
      limb(0.13, 0.135, 0.05, role === 'mother' ? P.motherApron : P.leather, { y: 0.03, depth: 0.76 }),
      limb(0.14, 0.27, p.thigh + p.shin - 0.02, top, { y: -0.01, depth: 0.8, segs: 11 }),
      ...(role === 'mother' ? [box(0.22, 0.6, 0.02, P.motherApron, [0, -0.3, 0.17], [0.12, 0, 0])] : []),
    ]);
  }
  for (const side of [1, -1] as const) {
    const sh = side === 1 ? j.shoulderL : j.shoulderR;
    const el = side === 1 ? j.elbowL : j.elbowR;
    const hd = side === 1 ? j.handL : j.handR;
    dress(sh, [limb(0.05, 0.044, p.upperArm, top)]);
    dress(el, [limb(0.042, 0.036, p.forearm * 0.6, top), limb(0.034, 0.032, p.forearm * 0.4, skin, { y: -p.forearm * 0.6 })]);
    dress(hd, hand(skin, side));
    const hp = side === 1 ? j.hipL : j.hipR;
    const kn = side === 1 ? j.kneeL : j.kneeR;
    const ft = side === 1 ? j.footL : j.footR;
    if (role === 'father') {
      dress(hp, [limb(0.07, 0.055, p.thigh, P.abelTrousers)]);
      dress(kn, [limb(0.055, 0.05, p.shin, P.abelBoot)]);
    }
    dress(ft, boot(role === 'father' ? P.abelBoot : P.leatherDark, P.leatherDark, 0.95));
  }
  rig.root.name = role;
  return rig;
}

/** The fallen ash branch: a forked limb with a few leaves. Points along +z from the grip. */
export function buildBranch(): THREE.Group {
  const g = new THREE.Group();
  const wood = merge([
    part(new THREE.CylinderGeometry(0.03, 0.022, 1.05, 6), P.woodLight, { position: [0, 0, 0.42], rotation: [Math.PI / 2, 0, 0] }),
    part(new THREE.CylinderGeometry(0.014, 0.02, 0.35, 5), P.woodLight, { position: [0.07, 0.02, 0.72], rotation: [Math.PI / 2, 0, -0.5] }),
    part(new THREE.CylinderGeometry(0.01, 0.014, 0.25, 5), P.wood, { position: [-0.05, 0.03, 0.55], rotation: [Math.PI / 2 - 0.3, 0, 0.6] }),
    part(new THREE.CylinderGeometry(0.034, 0.034, 0.05, 6), P.wood, { position: [0, 0, -0.1], rotation: [Math.PI / 2, 0, 0] }),
  ]);
  const leaves = merge([
    ball(0.035, P.oakLeafLight, [0.15, 0.04, 0.86], [1, 0.45, 1.5]),
    ball(0.03, P.oakLeaf, [-0.11, 0.06, 0.65], [1, 0.45, 1.5]),
    ball(0.028, P.birchLeaf, [0.02, 0.035, 0.96], [1, 0.45, 1.5]),
  ]);
  const a = new THREE.Mesh(wood, CLOTH);
  const b = new THREE.Mesh(leaves, CLOTH);
  a.castShadow = b.castShadow = true;
  g.add(a, b);
  g.name = 'branch';
  return g;
}

/** The ward that wraps the branch: a hard, faintly glowing shell around its head. */
export function buildShell(): THREE.Mesh {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: P.ward,
    emissive: P.ward,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.38,
    flatShading: true,
    depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(0.11, 0.11, 0.42);
  m.position.set(0, 0, 0.66);
  m.name = 'shell';
  return m;
}
