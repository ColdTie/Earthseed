/**
 * Enemy decisions. Pure: every option is priced and judged with the same
 * preview the player sees, and choices among near-equal options use the
 * seeded RNG, so the same seed always plays the same way.
 */
import { TUNING } from '../data/tuning';
import { ENEMY_PROFILES, type EnemyProfile, type TemplateId } from '../data/enemies';
import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import type { Action, CastParams, Caster, Encounter, RngState, Vec2, VerbRune } from './types';
import { previewCast } from './preview';
import { canAffect } from './binding';
import { distance } from './physics';
import { lowLine } from './energy';
import { wardBudget } from './wards';
import { reachableSamples } from './movement';
import { distanceToPolyline } from './geometry';
import { syncWorn } from './hazards';
import { next } from './rng';
import { canSee } from './world';
import { bankOf, villagerRoute } from './goals';
import { duelProblem } from './duel';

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
  // A gem carrier (spec 8.2) pays its wards from the gem: wearing them down costs the mage nothing.
  const gem = c.gems[0];
  return p.wards.map((w) => ({
    type: 'setWard' as const,
    casterId,
    wardType: w.type,
    pool: Math.floor((budget * w.share) / TUNING.wards.setupWaste),
    ...(gem ? { gemId: gem.id } : {}),
  }));
}

/** A decoy for the timeline (spec 8.2 feints): the best move that is not the real one, or none. */
export function planFeint(state: Encounter, casterId: string, real: Action, registry: RuneRegistry = RUNE_REGISTRY): Action | null {
  const options = scoreOptions(state, casterId, registry).sort((a, b) => b.score - a.score);
  return options.find((o) => !sameAction(o.action, real) && o.action.type !== 'pass')?.action ?? null;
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
  // Smoke, steam and fog break line of sight: no aiming at what it cannot see.
  const foes = state.casters.filter((c) => c.side !== me.side && !c.knockedOut && canSee(state, me, c));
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
    if (has('heatMetal')) {
      for (const o of state.objects.filter((x) => x.wornBy === foe.id && x.kind === 'metal')) {
        for (const power of AI.powers) out.push({ runes: ['heat', 'metal'], params: { power, targetIds: [o.id] }, tag: 'heatMetal' });
      }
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
  // Saving their village: water thrown at a fire, or the fire cooled below its ignition point.
  const mine = bankOf(state, me.position);
  const fires = objects.filter((o) => o.burning && bankOf(state, o.position) === mine);
  if (fires.length > 0) {
    if (has('douseFire')) {
      for (const w of objects.filter((x) => x.kind === 'water' && !x.river && x.temperature >= 0 && canAffect(x, me.id, pushVerbs))) {
        for (const f of fires) out.push({ runes: ['push', 'water'], params: { power: 0.35, targetIds: [w.id], aimAt: f.id }, tag: 'douseFire' });
      }
    }
    if (has('coolFire')) {
      for (const f of fires) out.push({ runes: ['cool', 'fire'], params: { power: 1, targetIds: [f.id] }, tag: 'coolFire' });
    }
  }
  if (has('block')) {
    const covered = new Set(me.wards.filter((w) => !w.broken).map((w) => w.type));
    for (const t of profile.wards.map((w) => w.type)) {
      if (!covered.has(t)) out.push({ runes: ['block'], params: { power: AI.blockPower, wardType: t }, tag: 'block' });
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
    // Their village: fires put out on their bank are worth a lot; fires set there cost as much.
    const mine = bankOf(state, me.position);
    const onMyBank = (id: string) => {
      const obj = state.objects.find((x) => x.id === id);
      return !!obj && bankOf(state, obj.position) === mine && obj.kind !== 'bridge';
    };
    gain += AI.saveValue * pv.douses.filter(onMyBank).length;
    gain -= AI.saveValue * pv.ignites.filter(onMyBank).length;
    const action: Action = { type: 'cast', casterId, runes: o.runes, params: o.params };
    // Repeating last turn's move is penalised, so they vary.
    const repeat = sameAction(state.lastActions[casterId], action) ? AI.repeatPenalty : 0;
    options.push({ action, score: gain - net * profile.costWeight - repeat, protective });
  }

  for (const s of me.sustained) {
    options.push({ action: { type: 'release', casterId, sustainedId: s.id }, score: s.upkeep * AI.releaseValue, protective: true });
  }
  // A counter caster may hold a counter instead (spec 8.2): worth more the more its foes can spend, and only if one can see it.
  if (profile.templates.includes('counter') && !me.counter) {
    const watchers = state.casters.filter((c) => c.side !== me.side && !c.knockedOut && canSee(state, c, me));
    if (watchers.length > 0) {
      const threat = Math.max(...watchers.map((c) => c.energy / c.maxEnergy));
      const action: Action = { type: 'counter', casterId, pool: me.maxEnergy * TUNING.counter.poolShare };
      const repeat = state.lastActions[casterId]?.type === 'counter' ? AI.repeatPenalty * 4 : 0;
      options.push({ action, score: TUNING.counter.aiValue * threat - repeat, protective: true });
    }
  }
  options.push({ action: { type: 'pass', casterId }, score: AI.waitValue, protective: true });
  return options;
}

function sameAction(a: Action | undefined, b: Action): boolean {
  if (!a || a.type !== b.type) return false;
  if (a.type === 'cast' && b.type === 'cast') return a.runes.join(' ') === b.runes.join(' ') && JSON.stringify(a.params) === JSON.stringify(b.params);
  return true;
}

/** Whether this mage has had enough and should run. */
export function wantsToFlee(me: Caster, profile: EnemyProfile): boolean {
  return profile.flees && me.energy < me.maxEnergy * AI.fleeShare;
}

/** Pick a move: the best, or one of those within the pick band of it (seeded). */
export function planMove(state: Encounter, casterId: string, registry: RuneRegistry = RUNE_REGISTRY): { action: Action; rng: RngState } {
  const me = state.casters.find((c) => c.id === casterId);
  const profile = me && profileOf(me);
  if (me && profile && wantsToFlee(me, profile)) return { action: { type: 'flee', casterId }, rng: state.rng };
  const options = scoreOptions(state, casterId, registry).sort((a, b) => b.score - a.score);
  const best = options[0]!;
  const band = Math.abs(best.score) * AI.pickBand;
  const near = options.filter((o) => o.score >= best.score - band);
  const [r, rng] = next(state.rng);
  return { action: near[Math.min(near.length - 1, Math.floor(r * near.length))]!.action, rng };
}

/** Whether a committed intent can still be carried out as planned. */
export function intentStillValid(state: Encounter, action: Action, registry: RuneRegistry = RUNE_REGISTRY): boolean {
  if (action.type === 'pass' || action.type === 'flee' || action.type === 'counter') return true;
  if (action.type === 'duel') return duelProblem(state, state.casters.find((c) => c.id === action.casterId)!, action.targetId) === null;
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

/** 0 far from the river, rising toward 1 at its bank (0 when the bridge or the bank is far). */
export function riverDanger(state: Encounter, p: Vec2): number {
  const r = state.river;
  if (!r) return 0;
  const d = Math.max(0, distanceToPolyline(p, r.points) - r.halfWidth);
  return Math.exp(-d / AI.riverScale);
}

/** How far `p` is from the villagers' way across (0 without villagers still to cross). */
export function distanceToVillagersWay(state: Encounter, p: Vec2): number {
  const g = state.goal;
  if (!g || g.kind !== 'villagersCross') return 0;
  const walking = state.villagers.filter((v) => v.state === 'waiting' || v.state === 'crossing');
  if (walking.length === 0) return 0;
  let best = Infinity;
  for (const v of walking) {
    const route = villagerRoute(state, v, g.safe) ?? [];
    best = Math.min(best, distanceToPolyline(p, [v.position, ...route]));
  }
  return best;
}

/** Value of standing at `p` for this mage, ignoring what it will cast. */
function placeValue(state: Encounter, me: Caster, profile: EnemyProfile, p: Vec2): number {
  let v = -AI.safetyWeight * (edgeDanger(state, p) + riverDanger(state, p));
  // Their goal first: stand in the villagers' way.
  v -= AI.guardWeight * Math.max(0, distanceToVillagersWay(state, p) - TUNING.villagers.fear * 0.8);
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
  if (!me || !profile || wantsToFlee(me, profile)) return null;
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
