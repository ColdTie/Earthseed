import { TUNING } from '../data/tuning';
import { bodyCost } from './body';

/**
 * The sleep spell, priced from physics. Sleep comes on as the warmth of the blood in the head
 * shifts; the spell pays for that heat (mass × specific heat × degrees), with an untrained caster's
 * waste, through the body curve. The slider's force runs from the lightest doze to the deepest sleep.
 */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The shift in degrees that a force on the slider buys. */
export function sleepDegrees(force: number): number {
  const S = TUNING.sleep;
  return S.minDegrees + (S.maxDegrees - S.minDegrees) * clamp01(force);
}

/** Raw heat for that shift, with the waste. */
export function sleepRaw(force: number): number {
  const S = TUNING.sleep;
  return S.headMassKg * S.specificHeat * sleepDegrees(force) * TUNING.body.waste;
}

/** What the sleep spell takes from Abel. */
export const sleepCost = (force: number): number => bodyCost(sleepRaw(force));

/** Where on the slider the sleep starts to last till morning. */
export function deepSleepForce(): number {
  const S = TUNING.sleep;
  return clamp01((S.deepDegrees - S.minDegrees) / (S.maxDegrees - S.minDegrees));
}

/** How long a sleep lasts: null till morning, or the number of Abel's turns he dozes. */
export function sleepTurns(force: number): number | null {
  const S = TUNING.sleep;
  const d = sleepDegrees(force);
  if (d >= S.deepDegrees - 1e-9) return null;
  return Math.max(1, Math.floor(d * S.dozeTurnsPerDegree));
}
