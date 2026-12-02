import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import type { CastParams, Encounter, KnockoutReason, Vec2 } from './types';
import type { SpellPrice } from './cost';
import { castSpell } from './spells';
import { isDrained } from './energy';
import { updateRebound } from './passives';
import { knockoutReason } from './knockout';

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
      /** Casters and objects the cast moves. */
      moves: { id: string; from: Vec2; to: Vec2 }[];
      /** Objects set flying with no aim, and their speed. */
      flings: { id: string; speed: number }[];
      /** Objects lifted, and their hold height. */
      lifts: { id: string; height: number }[];
      /** Anyone the cast would knock out (the caster included). */
      knockouts: { id: string; reason: KnockoutReason }[];
      /** Mages shoved into the river. Where they end up is a hidden roll, so it is not shown. */
      plunges: string[];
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
  const moves: { id: string; from: Vec2; to: Vec2 }[] = [];
  const knockouts: { id: string; reason: KnockoutReason }[] = [];
  for (const c of copy.casters) {
    const was = state.casters.find((x) => x.id === c.id)!;
    if (was.position.x !== c.position.x || was.position.y !== c.position.y) moves.push({ id: c.id, from: { ...was.position }, to: { ...c.position } });
    const reason = was.knockedOut ? null : knockoutReason(copy, c);
    if (reason) knockouts.push({ id: c.id, reason });
  }
  const flings: { id: string; speed: number }[] = [];
  const lifts: { id: string; height: number }[] = [];
  for (const o of copy.objects) {
    if (o.wornBy) continue; // jewelry just rides along with its wearer
    const was = state.objects.find((x) => x.id === o.id)!;
    if (was.position.x !== o.position.x || was.position.y !== o.position.y) moves.push({ id: o.id, from: { ...was.position }, to: { ...o.position } });
    if (o.speed > was.speed) flings.push({ id: o.id, speed: o.speed });
    if (o.height > was.height) lifts.push({ id: o.id, height: o.height });
  }
  // The river roll stays hidden: show the slide into the water, not where the current leaves them.
  const plunges: string[] = [];
  for (const e of res.events) {
    if (e.type !== 'plunge') continue;
    plunges.push(e.id);
    const m = moves.find((x) => x.id === e.id);
    if (m) m.to = { ...e.entry };
    const k = knockouts.findIndex((x) => x.id === e.id && x.reason === 'offTile');
    if (k >= 0) knockouts.splice(k, 1);
  }
  return {
    ok: true,
    plunges,
    moves,
    flings,
    lifts,
    knockouts,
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
