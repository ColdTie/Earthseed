/**
 * Enemy decisions. Pure: every option is priced and judged with the same
 * preview the player sees, and choices among near-equal options use the
 * seeded RNG, so the same seed always plays the same way.
 */
import { TUNING } from '../data/tuning';
import { ENEMY_PROFILES, type EnemyProfile, type TemplateId } from '../data/enemies';
import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import type { Action, CastParams, Caster, Encounter, RngState, Vec2, VerbRune, WardType } from './types';
import { previewCast } from './preview';
import { canAffect } from './binding';
import { distance } from './physics';
import { lowLine } from './energy';
import { wardBudget } from './wards';
import { reachableSamples } from './movement';
import { distanceToPolyline } from './geometry';
import { syncWorn } from './hazards';
import { isBurning } from './fire';
import { acrossRiver } from './villagers';
import { next } from './rng';

const AI = TUNING.ai;

export interface Option {
  action: Action;
  score: number;
  /** Protective moves are allowed even when low. */
  protective: boolean;
}

export function profileOf(c: Caster): EnemyProfile | null {
  return c.profile ? ENEMY_PROFILES[c.profile] ?? null : null;
}

/** Prefight wards from the profile, within the ward budget. */
export function prefightWards(state: Encounter, casterId: string): Action[] {
  const c = state.casters.find((x) => x.id === casterId);
  const p = c && profileOf(c);
  if (!c || !p) return [];
  const budget = wardBudget(c);
  return p.wards.map((w) => ({
    type: 'setWard' as const,
    casterId,
    wardType: w.type,
    pool: Math.floor((budget * w.share) / TUNING.wards.setupWaste),
  }));
}

function edgeDistance(state: Encounter, p: Vec2): number {
  return Math.min(state.tile.width / 2 - Math.abs(p.x), state.tile.depth / 2 - Math.abs(p.y));
}

/** 0 far from the edge, rising toward 1 at it. */
export function edgeDanger(state: Encounter, p: Vec2): number {
  return Math.exp(-Math.max(0, edgeDistance(state, p)) / AI.edgeScale);
}

/** Every move the profile allows, filled in with real targets and power levels. */
export function listOptions(state: Encounter, me: Caster, profile: EnemyProfile): { runes: string[]; params: CastParams; tag: TemplateId }[] {
  const foes = state.casters.filter((c) => c.side !== me.side && !c.knockedOut);
  const out: { runes: string[]; params: CastParams; tag: TemplateId }[] = [];
  const range = TUNING.distance.maxRange;
  const objects = state.objects.filter((o) => !o.destroyed && distance(me.position, o.position) <= range);
  const has = (t: TemplateId) => profile.templates.includes(t);
  const pushVerbs = [RUNE_REGISTRY.get('push') as VerbRune];

  for (const foe of foes) {
    if (has('throwStone')) {
      for (const o of objects.filter((x) => x.kind === 'stone' && canAffect(x, me.id, pushVerbs))) {
        for (const power of AI.powers) out.push({ runes: ['push', 'stone'], params: { power, targetIds: [o.id], aimAt: foe.id }, tag: 'throwStone' });
      }
    }
    if (has('airPush')) {
      for (const power of AI.powers) out.push({ runes: ['push'], params: { power, aimAt: foe.id }, tag: 'airPush' });
    }
    if (has('toppleTree')) {
      for (const o of objects.filter((x) => x.fallLength && distance(x.position, foe.position) <= (x.fallLength ?? 0) + TUNING.world.toppleHitRadius)) {
        out.push({ runes: ['push', 'wood'], params: { power: 0.5, targetIds: [o.id], aimAt: foe.id }, tag: 'toppleTree' });
      }
    }
    if (has('burnWood')) {
      for (const o of objects.filter((x) => (x.kind === 'log' || x.kind === 'bridge' || x.kind === 'tree') && !x.burning)) {
        if (distance(o.position, foe.position) <= (o.radius ?? 0.5) + TUNING.world.fireReach) {
          out.push({ runes: ['heat', 'wood'], params: { power: 1, targetIds: [o.id] }, tag: 'burnWood' });
        }
      }
    }
  }
  // Goals of its own: trap the villagers.
  const fleeing = state.villagers.filter((v) => v.status === 'walking' || v.status === 'waiting');
  const needBridge = fleeing.some((v) => !acrossRiver(state, v.position));
  if (has('burnBridge') && needBridge && state.river?.bridge) {
    const bridge = objects.find((o) => o.id === state.river!.bridge!.id && !o.burning);
    if (bridge) out.push({ runes: ['heat', 'wood'], params: { power: 1, targetIds: [bridge.id] }, tag: 'burnBridge' });
  }
  if (has('igniteGrass') && fleeing.length > 0) {
    const near = (o: { position: Vec2 }) => Math.min(...fleeing.map((v) => distance(v.position, o.position)));
    const grass = objects
      .filter((o) => o.kind === 'grass' && !o.burning && near(o) <= AI.grassNear)
      .sort((a, b) => near(a) - near(b))
      .slice(0, 4);
    for (const o of grass) out.push({ runes: ['heat', 'grass'], params: { power: 1, targetIds: [o.id] }, tag: 'igniteGrass' });
  }
  if (has('block')) {
    const covered = new Set(me.wards.filter((w) => !w.broken).map((w) => w.type));
    for (const t of ['object', 'elemental'] as WardType[]) {
      if (!covered.has(t) && profile.wards.some((w) => w.type === t)) {
        out.push({ runes: ['block'], params: { power: AI.blockPower, wardType: t }, tag: 'block' });
      }
    }
  }
  return out;
}

/** Score every option for `me`. Moves that would collapse it are never offered. */
export function scoreOptions(state: Encounter, casterId: string, registry: RuneRegistry = RUNE_REGISTRY): Option[] {
  const me = state.casters.find((c) => c.id === casterId);
  const profile = me && profileOf(me);
  if (!me || !profile) return [{ action: { type: 'pass', casterId }, score: 0, protective: true }];

  const floor = lowLine(me) + me.maxEnergy * (AI.safetyMargin + profile.safety);
  const low = me.energy < floor;
  const options: Option[] = [];

  for (const o of listOptions(state, me, profile)) {
    const pv = previewCast(state, casterId, o.runes, o.params, registry);
    if (!pv.ok || pv.collapses || pv.knockouts.some((k) => k.id === casterId)) continue;
    const net = pv.energyBefore - pv.energyAfter;
    const protective = o.tag === 'block';
    if (!protective && pv.energyAfter < floor) continue;
    if (low && !protective && net > me.maxEnergy * AI.cheapShare) continue;

    let gain = 0;
    for (const foe of state.casters.filter((c) => c.side !== me.side && !c.knockedOut)) {
      gain += Math.max(0, foe.energy - (pv.energies[foe.id] ?? foe.energy)) * AI.damageWeight;
      gain += (pv.wardLoss[foe.id] ?? 0) * AI.wardWeight;
      if (pv.knockouts.some((k) => k.id === foe.id)) gain += AI.knockoutBonus;
      if (pv.plunges.includes(foe.id)) gain += AI.riverBonus;
      const move = pv.moves.find((m) => m.id === foe.id);
      // Danger grows sharply near the edge: a shove there is worth far more than one from the middle.
      if (move) gain += AI.edgeBonus * (edgeDanger(state, move.to) - edgeDanger(state, move.from));
    }
    if (o.tag === 'block') gain += AI.blockValue;
    gain += goalGain(state, o.tag, pv.ignites);
    // Don't just repeat last turn's spell.
    if (state.lastCast[casterId] === o.runes.join(' ') && gain > 0) gain *= 1 - AI.repeatPenalty;
    options.push({ action: { type: 'cast', casterId, runes: o.runes, params: o.params }, score: gain - net * profile.costWeight, protective });
  }

  for (const s of me.sustained) {
    options.push({ action: { type: 'release', casterId, sustainedId: s.id }, score: s.upkeep * AI.releaseValue, protective: true });
  }
  options.push({ action: { type: 'pass', casterId }, score: AI.waitValue, protective: true });
  return options;
}

/** Value of a move toward the raider's own goal: a burning bridge, grass alight near the villagers. */
function goalGain(state: Encounter, tag: TemplateId, ignites: readonly string[]): number {
  const fleeing = state.villagers.filter((v) => v.status === 'walking' || v.status === 'waiting');
  if (fleeing.length === 0) return 0;
  let gain = 0;
  const bridgeId = state.river?.bridge?.id;
  if (bridgeId && ignites.includes(bridgeId) && fleeing.some((v) => !acrossRiver(state, v.position))) gain += AI.bridgeValue;
  if (tag === 'igniteGrass' || tag === 'burnBridge') {
    for (const id of ignites) {
      const o = state.objects.find((x) => x.id === id);
      if (o?.kind === 'grass' && fleeing.some((v) => distance(v.position, o.position) <= AI.grassNear)) gain += AI.grassValue;
    }
  }
  return gain;
}

/** Pick a move: the best, or one of those within the pick band of it (seeded). */
export function planMove(state: Encounter, casterId: string, registry: RuneRegistry = RUNE_REGISTRY): { action: Action; rng: RngState } {
  const options = scoreOptions(state, casterId, registry).sort((a, b) => b.score - a.score);
  const best = options[0]!;
  const band = Math.abs(best.score) * AI.pickBand;
  const near = options.filter((o) => o.score >= best.score - band);
  const [r, rng] = next(state.rng);
  return { action: near[Math.min(near.length - 1, Math.floor(r * near.length))]!.action, rng };
}

/** Whether a committed intent can still be carried out as planned. */
export function intentStillValid(state: Encounter, action: Action, registry: RuneRegistry = RUNE_REGISTRY): boolean {
  if (action.type === 'pass') return true;
  if (action.type !== 'cast' && action.type !== 'release') return false;
  const me = state.casters.find((c) => c.id === action.casterId);
  if (!me) return false;
  if (action.type === 'release') return me.sustained.some((s) => s.id === action.sustainedId);
  if (action.type !== 'cast') return false;
  const pv = previewCast(state, action.casterId, action.runes, action.params, registry);
  if (!pv.ok || pv.collapses) return false;
  if (action.params.aimAt && state.casters.find((c) => c.id === action.params.aimAt)?.knockedOut) return false;
  return true;
}

/** 1 inside a fire's reach, falling to 0 a little way beyond it. */
export function fireDanger(state: Encounter, p: Vec2): number {
  let worst = 0;
  for (const o of state.objects) {
    if (!isBurning(o)) continue;
    const d = distance(o.position, p) - (o.radius ?? 0.5) - TUNING.world.fireReach;
    worst = Math.max(worst, d <= 0 ? 1 : Math.max(0, 1 - d / AI.fireDanger));
  }
  return worst;
}

/** 0 far from the river, rising toward 1 at its bank (0 when the bridge or the bank is far). */
export function riverDanger(state: Encounter, p: Vec2): number {
  const r = state.river;
  if (!r) return 0;
  const d = Math.max(0, distanceToPolyline(p, r.points) - r.halfWidth);
  return Math.exp(-d / AI.riverScale);
}

/** Value of standing at `p` for this mage, ignoring what it will cast. */
function placeValue(state: Encounter, me: Caster, profile: EnemyProfile, p: Vec2): number {
  let v = -AI.safetyWeight * (edgeDanger(state, p) + riverDanger(state, p) + fireDanger(state, p));
  if (profile.looksUp ?? true) {
    const over = state.objects.some((o) => o.heldBy && o.heldBy !== me.id && o.height > 0 && distance(o.position, p) <= TUNING.reactions.dropRadius + 0.3);
    if (over) v -= AI.dropDanger;
  }
  const foes = state.casters.filter((c) => c.side !== me.side && !c.knockedOut);
  if (foes.length > 0) {
    const nearest = Math.min(...foes.map((f) => distance(f.position, p)));
    v -= AI.rangeWeight * (profile.range === 'near' ? Math.max(0, nearest - AI.nearRange) : Math.max(0, AI.farRange - nearest));
  }
  return v;
}

/**
 * Where to stand this turn: every reachable spot is judged by what the mage can do
 * from there (keeping its committed move if it still works), plus safety and range.
 * Returns null when staying put is best.
 */
export function planPosition(state: Encounter, casterId: string, registry: RuneRegistry = RUNE_REGISTRY): Vec2 | null {
  const me = state.casters.find((c) => c.id === casterId);
  const profile = me && profileOf(me);
  if (!me || !profile) return null;
  // Score on a copy without the log: much cheaper to copy again and again.
  const base: Encounter = { ...structuredClone(state), log: [] };
  const intent = state.intents[casterId];
  let best: { p: Vec2; v: number } | null = null;
  let here = -Infinity;
  for (const p of reachableSamples(base, base.casters.find((c) => c.id === casterId)!)) {
    const s: Encounter = structuredClone(base);
    const m = s.casters.find((c) => c.id === casterId)!;
    m.position = { ...p };
    syncWorn(s);
    let act: number;
    if (intent && intent.round === s.round && intentStillValid(s, intent.action, registry)) {
      const match = scoreOptions(s, casterId, registry).find((o) => JSON.stringify(o.action) === JSON.stringify(intent.action));
      act = (match?.score ?? 0) + AI.keepIntentBonus;
    } else {
      act = Math.max(...scoreOptions(s, casterId, registry).map((o) => o.score));
    }
    const v = act + placeValue(s, m, profile, p);
    if (p.x === me.position.x && p.y === me.position.y) here = v;
    if (!best || v > best.v) best = { p, v };
  }
  if (!best || best.v < here + AI.moveMinGain) return null;
  return best.p;
}
