import { TUNING } from '../data/tuning';
import type { Material } from '../data/materials';
import type { Phase } from './types';

const { gravity, airDensity } = TUNING.physics;

/** Lift: m·g·h. */
export function liftCost(mass: number, height: number): number {
  return mass * gravity * Math.max(0, height);
}

/** Push or throw: ½·m·v². */
export function kineticCost(mass: number, speed: number): number {
  return 0.5 * mass * speed * speed;
}

/** Push air: kinetic energy of a volume of air moved at a speed. */
export function airPushCost(volume: number, speed: number): number {
  return kineticCost(airDensity * volume, speed);
}

export function phaseAt(material: Material, temperature: number): Phase {
  if (temperature < material.meltPoint) return 'solid';
  if (temperature < material.boilPoint) return 'liquid';
  return 'gas';
}

/**
 * Energy to move `mass` of `material` from t0 to t1 (°C), including latent heat
 * for every phase boundary crossed. Always positive: heating and cooling both cost.
 */
export function thermalCost(material: Material, mass: number, t0: number, t1: number): number {
  if (t0 === t1) return 0;
  const up = t1 > t0;
  const lo = Math.min(t0, t1);
  const hi = Math.max(t0, t1);
  const { meltPoint, boilPoint, specificHeat: c } = material;

  // Sensible heat, split into the phase bands the range passes through.
  const band = (from: number, to: number): number => Math.max(0, Math.min(hi, to) - Math.max(lo, from));
  let energy =
    c.solid * band(-Infinity, meltPoint) +
    c.liquid * band(meltPoint, boilPoint) +
    c.gas * band(boilPoint, Infinity);
  energy *= mass;

  // Latent heat when the phase changes across a boundary.
  const p0 = phaseAt(material, t0);
  const p1 = phaseAt(material, t1);
  const order: Phase[] = ['solid', 'liquid', 'gas'];
  const i0 = order.indexOf(p0);
  const i1 = order.indexOf(p1);
  const [a, b] = up ? [i0, i1] : [i1, i0];
  if (a <= 0 && b >= 1) energy += mass * material.latentFusion;
  if (a <= 1 && b >= 2) energy += mass * material.latentVaporization;
  return energy;
}

/** Range multiplier: 1 + linear·d + quadratic·d². */
export function distanceMultiplier(distance: number): number {
  const { linear, quadratic } = TUNING.distance;
  const d = Math.max(0, distance);
  return 1 + linear * d + quadratic * d * d;
}

/** How far a body slides when given kinetic energy `energy`. */
export function slideDistance(energy: number, mass: number, friction: number = TUNING.physics.groundFriction): number {
  if (energy <= 0) return 0;
  const speedSq = (2 * energy) / mass;
  return speedSq / (2 * friction * gravity);
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
