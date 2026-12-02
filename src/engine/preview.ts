import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import type { CastParams, Encounter } from './types';
import type { SpellPrice } from './cost';
import { castSpell } from './spells';
import { isDrained } from './energy';
import { updateRebound } from './passives';

export type CastPreview =
  | {
      ok: true;
      price: SpellPrice;
      /** What is paid this turn (the first instalment for `slowly`). */
      payNow: number;
      refund: number;
      energyBefore: number;
      energyAfter: number;
      drains: boolean; // ends below the low line
      collapses: boolean; // ends at zero
      rebounds: boolean; // would trigger Rebound right away
    }
  | { ok: false; error: string };

/**
 * What casting would do, without doing it. Runs the real cast on a copy,
 * so the preview always matches the engine. Never changes `state`.
 */
export function previewCast(
  state: Encounter,
  casterId: string,
  runes: readonly string[],
  params: CastParams,
  registry: RuneRegistry = RUNE_REGISTRY,
): CastPreview {
  const copy = structuredClone(state);
  const caster = copy.casters.find((c) => c.id === casterId);
  if (!caster) return { ok: false, error: `Unknown caster ${casterId}.` };
  const before = caster.energy;
  const res = castSpell(copy, caster, runes, params, registry);
  if (!res.ok) return { ok: false, error: res.error };
  const rebounds = caster.energy > 0 && updateRebound(caster);
  return {
    ok: true,
    price: res.price,
    payNow: res.price.spread ? res.price.spread.perTurn : res.price.total,
    refund: res.refund,
    energyBefore: before,
    energyAfter: caster.energy,
    drains: caster.energy > 0 && isDrained(caster),
    collapses: caster.energy <= 0,
    rebounds,
  };
}
