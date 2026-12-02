import { TUNING } from '../data/tuning';

export interface BarSegments {
  /** Share of the bar that stays after paying (solid fill). */
  kept: number;
  /** Share about to be spent (flickers). Starts at `kept`. */
  cost: number;
  /** Share coming back from Quick Recovery, drawn from `kept`. */
  refund: number;
  lowLine: number;
  recoveryLine: number;
  overcast: boolean;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Bar segments for `energy` of `max`, previewing a payment and refund. All shares sit in [0, 1]. */
export function barSegments(energy: number, max: number, payNow = 0, refund = 0): BarSegments {
  const m = Math.max(1, max);
  const now = clamp01(energy / m);
  const kept = clamp01((energy - payNow) / m);
  const cost = Math.max(0, now - kept);
  const back = payNow >= energy ? 0 : Math.min(cost, clamp01(refund / m));
  return {
    kept,
    cost,
    refund: back,
    lowLine: TUNING.energy.lowLine,
    recoveryLine: TUNING.energy.recoveryLine,
    overcast: payNow >= energy && payNow > 0,
  };
}

/** How much a guarded mind dims its glow (1 = not at all). Spec 7.2. */
export function guardDim(guardValue: number): number {
  const { glowGuardFree, glowGuardSpan, glowMaxDim } = TUNING.scry;
  const over = Math.min(1, Math.max(0, (guardValue - glowGuardFree) / glowGuardSpan));
  return 1 - glowMaxDim * over;
}

/** Glow strength for a mage: follows energy share, flickers while Drained. */
export function glowIntensity(energy: number, max: number, timeSeconds: number, previewDrop = 0): number {
  const { glowMin, glowMax, glowFlickerDepth, flickerHz } = TUNING.ui;
  const e = Math.max(0, energy - previewDrop);
  if (e <= 0) return 0;
  const share = clamp01(e / Math.max(1, max));
  let i = glowMin + (glowMax - glowMin) * share;
  if (share < TUNING.energy.lowLine) {
    const wave = 0.5 + 0.5 * Math.sin(timeSeconds * Math.PI * 2 * flickerHz);
    i *= 1 - glowFlickerDepth * wave;
  }
  return i;
}
