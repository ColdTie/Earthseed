import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import { TUNING } from '../data/tuning';
import type { CastParams, Cloud, Encounter, KnockoutReason, Vec2 } from './types';
import type { SpellPrice } from './cost';
import { castSpell } from './spells';
import { isDrained } from './energy';
import { updateRebound } from './passives';
import { knockoutReason } from './knockout';
import { deathChance, mindDeathChance } from './life';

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
      /** Energy each mage ends with (river damage left out: it is a hidden roll). */
      energies: Record<string, number>;
      /** Ward strength each mage loses. */
      wardLoss: Record<string, number>;
      /** Everything the spell will touch: a vague spell names the lot. */
      touches: string[];
      /** Things the cast sets alight, and fires it puts out. */
      ignites: string[];
      douses: string[];
      /** River strips the spell holds still (upkeep every turn until released). */
      holds: string[];
      /** Clouds the cast raises (steam, fog), and whether it sets the wind. */
      clouds: { id: string; kind: Cloud['kind'] }[];
      wind: boolean;
      /** Life drawn to pay (spec 6): the source, how much, and the chance it dies (the roll itself stays hidden). */
      draw: { id: string; amount: number; deathChance: number } | null;
      /** Mages hit by their true name: their wards did not answer (spec 6.3). */
      named: string[];
      /** Objects a ward specialist's rule kept from the spell (spec 8.2). */
      kept: string[];
      /** A held counter this spell would meet (spec 8.2): who, and whether it unravels the spell. */
      counter: { id: string; cancelled: boolean } | null;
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
  const energies: Record<string, number> = {};
  for (const c of copy.casters) {
    const was = state.casters.find((x) => x.id === c.id)!;
    // Hide the river roll's damage too.
    energies[c.id] = plunges.includes(c.id) ? Math.min(was.energy, c.energy + TUNING.world.riverDamage) : c.energy;
  }
  const wardLoss: Record<string, number> = {};
  for (const c of copy.casters) {
    const was = state.casters.find((x) => x.id === c.id)!;
    const before = was.wards.reduce((sum, w) => sum + (w.broken ? 0 : w.pool), 0);
    const after = c.wards.filter((w) => was.wards.some((x) => x.id === w.id)).reduce((sum, w) => sum + (w.broken ? 0 : w.pool), 0);
    wardLoss[c.id] = Math.max(0, before - after);
  }
  const touches = [...new Set(res.price.lines.map((l) => l.targetId).filter((id): id is string => id !== null))];
  const ignites = res.events.filter((e) => e.type === 'ignite').map((e) => e.id);
  const douses = res.events.filter((e) => e.type === 'douse').map((e) => e.id);
  const holds = res.events.filter((e) => e.type === 'hold').map((e) => e.id);
  const drawEvent = res.events.find((e) => e.type === 'draw');
  const drawSource = drawEvent && state.objects.find((o) => o.id === drawEvent.id);
  const drawMindSource = drawEvent && state.casters.find((c) => c.id === drawEvent.id);
  const draw = drawEvent && drawSource
    ? { id: drawEvent.id, amount: drawEvent.amount, deathChance: deathChance(drawSource, drawEvent.amount) }
    : drawEvent && drawMindSource
      ? { id: drawEvent.id, amount: drawEvent.amount, deathChance: mindDeathChance(drawMindSource, drawEvent.amount) }
      : null;
  const clouds = res.events.flatMap((e) => (e.type === 'cloud' ? [{ id: e.id, kind: e.kind }] : []));
  const wind = res.events.some((e) => e.type === 'gust');
  return {
    ok: true,
    touches,
    ignites,
    douses,
    holds,
    draw,
    named: [...new Set(res.events.flatMap((e) => (e.type === 'named' ? [e.id] : [])))],
    kept: res.events.flatMap((e) => (e.type === 'kept' ? [e.id] : [])),
    counter: res.events.flatMap((e) => (e.type === 'counter' ? [{ id: e.by, cancelled: e.cancelled }] : []))[0] ?? null,
    clouds,
    wind,
    energies,
    wardLoss,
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
