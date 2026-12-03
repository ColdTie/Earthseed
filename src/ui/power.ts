import { TUNING } from '../data/tuning';
import type { VerbRune } from '../data/runes';
import { vael } from '../engine/log';
import { powerValue } from '../engine/cost';

/** The slider's value in the verb's own unit. */
export function formatPower(verb: VerbRune, power: number): string {
  const v = powerValue(verb, power);
  switch (verb.power.unit) {
    case 'm':
      return `${v.toFixed(1)} m`;
    case 'm/s':
      return `${v.toFixed(0)} m/s`;
    case '°C':
      return `${(verb.heatSign ?? 1) > 0 ? '+' : '−'}${v.toFixed(0)} °C`;
    case 'J':
      return `${vael(v)} ward`;
    case 'none':
      return '';
  }
}

export function hasPower(verbs: readonly VerbRune[]): boolean {
  return verbs.some((v) => v.power.unit !== 'none');
}

export function clampPower(p: number): number {
  return Math.min(1, Math.max(0, Math.round(p * 1000) / 1000));
}

/** Nudge by one step ([ or ]). */
export function stepPower(p: number, dir: 1 | -1): number {
  return clampPower(p + dir * TUNING.ui.powerStep);
}
