import type { Pose } from './models/rig';

/** Pose library. Each returns a full pose for a moment `t` (seconds) or a progress `u` in [0, 1]. */

const sin = Math.sin;

export type Stance = 'abel' | 'abelArmed' | 'soldierSword' | 'soldierSpear' | 'soldierLantern' | 'mage' | 'father' | 'mother' | 'sister';

/** Standing, breathing, with the stance of whoever it is. */
export function idle(stance: Stance, t: number): Pose {
  const b = sin(t * 1.9) * 0.025;
  const sway = sin(t * 0.9) * 0.04;
  const base: Pose = {
    joints: {
      chest: [b, sway * 0.5, 0],
      head: [-b, -sway, 0],
      shoulderL: [0.05, 0, 0.1],
      shoulderR: [0.05, 0, -0.1],
      elbowL: [-0.18, 0, 0],
      elbowR: [-0.18, 0, 0],
      hipL: [0.02, 0, 0.04],
      hipR: [-0.04, 0, -0.04],
      kneeL: [0.05, 0, 0],
      kneeR: [0.08, 0, 0],
    },
  };
  const j = base.joints;
  switch (stance) {
    case 'abelArmed':
      j.shoulderR = [-0.12 + b, 0, -0.16];
      j.elbowR = [-0.35, 0, 0];
      j.handR = [0.95, 0, 0];
      j.hipL = [-0.18, 0, 0.06];
      j.hipR = [0.14, 0, -0.06];
      j.kneeR = [0.25, 0, 0];
      break;
    case 'soldierSword':
      j.shoulderR = [-0.55 + b, 0, -0.12];
      j.elbowR = [-0.75, 0, 0];
      j.handR = [0.35, 0, 0];
      j.shoulderL = [-0.25, 0, 0.25];
      j.elbowL = [-0.6, 0, 0];
      j.hipL = [-0.22, 0, 0.06];
      j.hipR = [0.16, 0, -0.06];
      j.kneeL = [0.12, 0, 0];
      j.kneeR = [0.3, 0, 0];
      j.chest = [0.06 + b, -0.25, 0];
      break;
    case 'soldierSpear':
      j.shoulderR = [-0.25, 0, -0.1];
      j.elbowR = [-1.2, 0, 0];
      j.handR = [0.0, 0, 0];
      j.shoulderL = [-0.9, 0, -0.1];
      j.elbowL = [-0.5, 0, 0];
      j.hipL = [-0.25, 0, 0.06];
      j.hipR = [0.2, 0, -0.06];
      j.kneeR = [0.3, 0, 0];
      j.chest = [0.08 + b, 0.35, 0];
      break;
    case 'soldierLantern':
      // Spear in the right hand, the lantern held out before him in the left.
      j.shoulderR = [-0.25, 0, -0.1];
      j.elbowR = [-1.2, 0, 0];
      j.handR = [0.0, 0, 0];
      j.shoulderL = [-1.0 + b, 0, 0.12];
      j.elbowL = [-0.45, 0, 0];
      j.handL = [1.0, 0, 0];
      j.chest = [0.05 + b, 0.12, 0];
      j.head = [-0.08 - b, 0.1 - sway, 0];
      break;
    case 'mage':
      // Upright and unhurried, his left hand raised a little before him: feeling for magic.
      j.shoulderL = [-0.7 + b, 0, 0.14];
      j.elbowL = [-0.85, 0, 0];
      j.handL = [0.35, 0, 0];
      j.shoulderR = [0.06, 0, -0.08];
      j.elbowR = [-0.15, 0, 0];
      j.chest = [-0.04 + b, sway * 0.3, 0];
      j.head = [-0.06 - b, -sway * 0.6, 0];
      break;
    case 'father':
      // Arms spread in front of his wife and daughter.
      j.shoulderL = [-0.3, 0, 0.75];
      j.shoulderR = [-0.3, 0, -0.75];
      j.elbowL = [-0.3, 0, 0];
      j.elbowR = [-0.3, 0, 0];
      j.chest = [0.1 + b, 0, 0];
      break;
    case 'mother':
      j.shoulderL = [-0.5, 0, -0.2];
      j.shoulderR = [-0.6, 0, 0.25];
      j.elbowL = [-1.1, 0, 0];
      j.elbowR = [-1.0, 0, 0];
      j.chest = [0.15 + b, 0, 0];
      break;
    case 'sister':
      j.shoulderL = [-0.9, 0, 0.1];
      j.shoulderR = [-0.9, 0, -0.1];
      j.elbowL = [-1.5, 0, 0];
      j.elbowR = [-1.5, 0, 0];
      j.chest = [0.2 + b, 0, 0];
      j.head = [0.25, 0, 0];
      base.lift = -0.04;
      j.kneeL = [0.3, 0, 0];
      j.kneeR = [0.3, 0, 0];
      j.hipL = [-0.3, 0, 0];
      j.hipR = [-0.3, 0, 0];
      break;
    default:
      break;
  }
  return base;
}

/** A walk cycle at phase `ph` (radians), keeping the arm pose of the stance where it holds a weapon. */
export function walk(stance: Stance, ph: number): Pose {
  const s = sin(ph);
  const c = Math.cos(ph);
  const pose = idle(stance, 0);
  const j = pose.joints;
  j.hipL = [-0.55 * s, 0, 0.03];
  j.hipR = [0.55 * s, 0, -0.03];
  j.kneeL = [0.15 + 0.55 * Math.max(0, c), 0, 0];
  j.kneeR = [0.15 + 0.55 * Math.max(0, -c), 0, 0];
  j.footL = [0.2 * s, 0, 0];
  j.footR = [-0.2 * s, 0, 0];
  j.chest = [0.08, 0.12 * s, 0];
  // A lantern stays held out; the mage lowers his raised hand to walk.
  if (stance !== 'soldierLantern') j.shoulderL = [0.45 * s, 0, 0.08];
  if (stance === 'mage') {
    j.elbowL = [-0.18, 0, 0];
    j.handL = [0, 0, 0];
  }
  if (stance === 'abel' || stance === 'mage' || stance === 'father' || stance === 'mother' || stance === 'sister') j.shoulderR = [-0.45 * s, 0, -0.08];
  pose.lift = -Math.abs(sin(ph)) * 0.03;
  return pose;
}

/** An overhand blow: wind up behind the head, then bring it down. u in [0, 1]. */
export function strike(u: number, armed: 'branch' | 'sword'): Pose {
  const wind = Math.min(1, u / 0.45);
  const down = Math.max(0, (u - 0.45) / 0.3);
  const k = down > 0 ? Math.min(1, down) : 0;
  const up = (1 - k) * wind;
  const pose: Pose = {
    joints: {
      shoulderR: [-3.0 * up + -0.95 * k, 0, -0.15],
      elbowR: [-0.5 * up - 0.1 * k, 0, 0],
      handR: [0.3 * up + 1.0 * k, 0, 0],
      shoulderL: [-0.4 * up - 0.2 * k, 0, 0.3],
      elbowL: [-0.6, 0, 0],
      chest: [-0.15 * up + 0.3 * k, 0.35 * up - 0.35 * k, 0],
      head: [0.1 * k, -0.2 * up + 0.2 * k, 0],
      hipL: [-0.4, 0, 0.06],
      hipR: [0.3, 0, -0.06],
      kneeL: [0.25 * k, 0, 0],
      kneeR: [0.35, 0, 0],
    },
    lift: -0.05 * k,
  };
  if (armed === 'sword') pose.joints.handR = [0.1 * up + 0.6 * k, 0, 0];
  return pose;
}

/** Thrusting an open hand at the target: the pressure push. u in [0, 1]. */
export function castPush(u: number): Pose {
  const k = Math.min(1, u / 0.35);
  const hold = u > 0.35 ? 1 : k;
  return {
    joints: {
      shoulderL: [-1.5 * hold, 0, 0.1],
      elbowL: [-0.4 * (1 - hold), 0, 0],
      handL: [-1.1 * hold, 0, 0],
      shoulderR: [0.45 * hold, 0, -0.2],
      elbowR: [-0.5, 0, 0],
      handR: [0.5, 0, 0],
      chest: [0.12 * hold, -0.35 * hold, 0],
      head: [0, 0.25 * hold, 0],
      hipL: [-0.4 * hold, 0, 0.05],
      hipR: [0.35 * hold, 0, -0.05],
      kneeL: [0.25 * hold, 0, 0],
      kneeR: [0.2, 0, 0],
    },
    lift: -0.05 * hold,
  };
}

/** Bending to grab something from the ground. u in [0, 1], down and back up. */
export function pickUp(u: number): Pose {
  const k = sin(Math.min(1, u) * Math.PI);
  return {
    joints: {
      hips: [0.55 * k, 0, 0],
      chest: [0.35 * k, 0, 0],
      hipL: [-1.0 * k, 0, 0.05],
      hipR: [-0.5 * k, 0, -0.05],
      kneeL: [1.3 * k, 0, 0],
      kneeR: [1.1 * k, 0, 0],
      footL: [-0.3 * k, 0, 0],
      shoulderR: [-1.0 * k, 0, -0.1],
      elbowR: [-0.2 * k, 0, 0],
      shoulderL: [-0.4 * k, 0, 0.2],
    },
    lift: -0.32 * k,
  };
}

/** Hit and reeling back. u in [0, 1]. */
export function flinch(u: number): Pose {
  const k = sin(Math.min(1, u) * Math.PI);
  return {
    joints: {
      chest: [-0.35 * k, 0.2 * k, 0],
      head: [-0.3 * k, 0, 0],
      shoulderL: [-1.2 * k, 0, 0.4],
      elbowL: [-1.4 * k, 0, 0],
      shoulderR: [-0.3, 0, -0.2],
      elbowR: [-0.5, 0, 0],
      hipL: [0.2 * k, 0, 0],
      kneeR: [0.4 * k, 0, 0],
    },
    tilt: 0.15 * k,
  };
}

/** Lying on the back where a fall left them. `t` drives a small dazed stir. */
export function fallen(t: number, stir: boolean): Pose {
  const w = stir ? sin(t * 3) * 0.15 : 0;
  return {
    joints: {
      head: [0.2, 0.4 + w, 0],
      shoulderL: [0.2, 0, 1.3 + w * 0.5],
      shoulderR: [0.3, 0, -1.1],
      elbowL: [-0.5, 0, 0],
      elbowR: [-0.3, 0, 0],
      hipL: [-0.35, 0, 0.15],
      hipR: [0.05, 0, -0.1],
      kneeL: [0.8 + w, 0, 0],
      kneeR: [0.2, 0, 0],
    },
    tilt: Math.PI / 2 - 0.08,
    lift: 0.13,
  };
}

/** Thrown through the air: limbs flung forward. */
export function flung(): Pose {
  return {
    joints: {
      chest: [0.4, 0, 0],
      head: [0.3, 0, 0],
      shoulderL: [-1.7, 0, 0.5],
      shoulderR: [-1.6, 0, -0.5],
      hipL: [-0.9, 0, 0.1],
      hipR: [-0.6, 0, -0.1],
      kneeL: [0.9, 0, 0],
      kneeR: [0.5, 0, 0],
    },
    tilt: 0.9,
    lift: 0.25,
  };
}

/** Arms open for the reunion. */
export function embrace(t: number): Pose {
  const b = sin(t * 2) * 0.05;
  return {
    joints: {
      shoulderL: [-1.1, 0, 0.5 + b],
      shoulderR: [-1.1, 0, -0.5 - b],
      elbowL: [-0.9, 0, 0],
      elbowR: [-0.9, 0, 0],
      chest: [0.05, 0, 0],
    },
  };
}

/** Asleep on the back, breathing slowly. The body lies centred on the spot where the feet would stand. */
export function asleep(t: number): Pose {
  const b = sin(t * 1.1) * 0.03;
  return {
    joints: {
      chest: [b, 0, 0],
      head: [0.12, 0.35, 0],
      shoulderL: [0.05, 0, 0.22],
      shoulderR: [0.05, 0, -0.22],
      elbowL: [-0.55, 0, 0],
      elbowR: [-0.4, 0, 0],
      hipL: [-0.18, 0, 0.05],
      hipR: [-0.05, 0, -0.05],
      kneeL: [0.4, 0, 0],
      kneeR: [0.15, 0, 0],
    },
    tilt: Math.PI / 2 - 0.04,
    lift: 0.18,
    shift: -0.85,
  };
}

/** Somewhere between two poses: t = 0 is `a`, 1 is `b`. */
export function mix(a: Pose, b: Pose, t: number): Pose {
  const joints: Pose['joints'] = {};
  for (const name of new Set([...Object.keys(a.joints), ...Object.keys(b.joints)]) as Set<keyof Pose['joints']>) {
    const x = a.joints[name] ?? [0, 0, 0];
    const y = b.joints[name] ?? [0, 0, 0];
    joints[name] = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
  }
  const m = (p: number | undefined, q: number | undefined) => (p ?? 0) + ((q ?? 0) - (p ?? 0)) * t;
  return { joints, lift: m(a.lift, b.lift), tilt: m(a.tilt, b.tilt), shift: m(a.shift, b.shift) };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Woken: sit up from the bedroll into a crouch, then stand. u in [0, 1]. */
export function rise(u: number, stance: Stance): Pose {
  const crouch = pickUp(0.5);
  if (u < 0.55) return mix(asleep(0), crouch, ease(u / 0.55));
  return mix(crouch, idle(stance, 0), ease((u - 0.55) / 0.45));
}

/** Falling asleep where he stands: down to a crouch, then over onto his back. u in [0, 1]. */
export const slump = (u: number, stance: Stance): Pose => rise(1 - u, stance);

/** Locked in a mind battle: hands pressed to the temples, head thrown back, trembling. */
export function held(t: number): Pose {
  const w = sin(t * 23) * 0.02 + sin(t * 7.3) * 0.015;
  return {
    joints: {
      chest: [-0.1 + w, 0, 0],
      head: [-0.28 - w, w * 2, 0],
      shoulderL: [-2.2, 0, 0.62],
      elbowL: [-2.0, 0, 0],
      handL: [0.35, 0, 0],
      shoulderR: [-2.2, 0, -0.62],
      elbowR: [-2.0, 0, 0],
      handR: [0.35, 0, 0],
      hipL: [-0.04, 0, 0.1],
      hipR: [0.04, 0, -0.1],
      kneeL: [0.15, 0, 0],
      kneeR: [0.15, 0, 0],
    },
    lift: -0.01,
  };
}

/** Collapsed to the knees, spent. */
export function collapse(): Pose {
  return {
    joints: {
      hips: [0.2, 0, 0],
      chest: [0.5, 0, 0],
      head: [0.5, 0, 0],
      hipL: [-1.4, 0, 0.1],
      hipR: [-1.4, 0, -0.1],
      kneeL: [2.4, 0, 0],
      kneeR: [2.4, 0, 0],
      footL: [0.6, 0, 0],
      footR: [0.6, 0, 0],
      shoulderL: [0.1, 0, 0.1],
      shoulderR: [0.1, 0, -0.1],
    },
    lift: -0.48,
  };
}
