import { TUNING } from '../data/tuning';
import type { Action, Caster, Encounter, Knowledge, WardType } from './types';
import { guard } from './passives';
import { spend } from './energy';
import { next } from './rng';
import { vael, log } from './log';
import { canSee } from './world';

export const LAYERS = ['wards', 'energy', 'intent', 'stats', 'name'] as const;
export type Layer = (typeof LAYERS)[number];

/** Energy needed to reveal `layers` layers of this mind right now. */
export function scryCost(target: Caster, layers: number): number {
  return guard(target) * TUNING.scry.joulesPerGuard * Math.max(0, layers);
}

/** How many layers a spend reaches before the hidden roll. */
export function layersFor(target: Caster, spendJ: number): number {
  const step = scryCost(target, 1);
  if (step <= 0) return TUNING.scry.layers;
  return Math.min(TUNING.scry.layers, Math.floor(spendJ / step + 1e-9));
}

export function canScry(state: Encounter, observerId: string, targetId: string): string | null {
  if (observerId === targetId) return 'You cannot scry yourself.';
  const t = state.casters.find((c) => c.id === targetId);
  if (!t) return `Unknown mage ${targetId}.`;
  if (t.knockedOut) return `${t.name} is down.`;
  const me = state.casters.find((c) => c.id === observerId);
  if (me && !canSee(state, me, t)) return `You cannot see ${t.name} through the ${describeCover(state, me, t)}.`;
  const s = state.scried;
  if (s && s.round === state.round && s.turnIndex === state.turnIndex) return 'You have already scried this turn.';
  return null;
}

/**
 * Spend energy against the target's Guard. A hidden roll nudges the effective
 * spend; every Guard step it beats reveals one more layer. Mutates `state`.
 */
export function scry(state: Encounter, observer: Caster, targetId: string, spendJ: number): number {
  const target = state.casters.find((c) => c.id === targetId)!;
  const [r, rng] = next(state.rng);
  state.rng = rng;
  const effective = spendJ * (1 + TUNING.scry.rollSpread * (2 * r - 1));
  const layers = layersFor(target, effective);
  spend(observer, spendJ);
  state.scried = { round: state.round, turnIndex: state.turnIndex };

  const byObserver = (state.knowledge[observer.id] ??= {});
  const k: Knowledge = (byObserver[targetId] ??= {});
  if (layers >= 1) k.wards = true;
  if (layers >= 2) k.energyRound = state.round;
  if (layers >= 3) k.intentRound = state.round;
  if (layers >= 4) k.stats = true;
  const named = layers >= 5 && !!target.trueName && !k.name;
  if (layers >= 5 && target.trueName) k.name = true;
  const what = layers === 0 ? 'nothing' : LAYERS.slice(0, Math.min(layers, target.trueName ? 5 : 4)).join(', ');
  log(state, observer.id, `${observer.name} scries ${target.name} (${vael(spendJ)}) and learns ${what}.`);
  if (named) log(state, observer.id, `${target.name}'s true name is ${target.trueName}. Spoken, the wards will not answer.`);
  return layers;
}

function describeCover(state: Encounter, a: Caster, b: Caster): string {
  const mid = { x: (a.position.x + b.position.x) / 2, y: (a.position.y + b.position.y) / 2 };
  const near = [...state.clouds].sort((p, q) => Math.hypot(p.position.x - mid.x, p.position.y - mid.y) - Math.hypot(q.position.x - mid.x, q.position.y - mid.y))[0];
  return near?.kind ?? 'haze';
}

/** Layers the observer currently knows about the target, with expiry applied. */
export function knownLayers(state: Encounter, observerId: string, targetId: string): Set<Layer> {
  const k = state.knowledge[observerId]?.[targetId];
  const out = new Set<Layer>();
  if (!k) return out;
  if (k.wards) out.add('wards');
  if (k.energyRound === state.round) out.add('energy');
  const round = state.intents[targetId]?.round;
  if ((k.intentRound !== undefined && round === k.intentRound) || (k.trueIntentRound !== undefined && round === k.trueIntentRound)) out.add('intent');
  if (k.stats) out.add('stats');
  if (k.name) out.add('name');
  return out;
}

/** Whether the observer knows the target's true name (spec 6.3). */
export function knowsName(state: Encounter, observerId: string, targetId: string): boolean {
  return state.knowledge[observerId]?.[targetId]?.name === true;
}

/**
 * The intent this observer would see on the timeline: the true move once a won duel has shown it,
 * otherwise the feint if the target feints, otherwise the move itself. `seen` is whether it is
 * unblurred for the observer; `feint` whether what shows is the decoy.
 */
export function shownIntent(state: Encounter, observerId: string, targetId: string): { action: Action; seen: boolean; feint: boolean } | null {
  const intent = state.intents[targetId];
  if (!intent) return null;
  const k = state.knowledge[observerId]?.[targetId];
  const truth = k?.trueIntentRound !== undefined && k.trueIntentRound === intent.round;
  const seen = truth || knownLayers(state, observerId, targetId).has('intent');
  if (truth || !intent.feint) return { action: intent.action, seen, feint: false };
  return { action: intent.feint, seen, feint: true };
}

/** The target has acted: what anyone knew of its intent is spent. */
export function forgetIntent(state: Encounter, targetId: string): void {
  for (const byObserver of Object.values(state.knowledge)) {
    const k = byObserver[targetId];
    if (k) {
      delete k.intentRound;
      delete k.trueIntentRound;
    }
  }
}

/** Remember ward rules that answered (or let through) an observer's hit: the log names them (spec 5). */
export function noteRules(state: Encounter, observerId: string, targetId: string, types: readonly WardType[]): void {
  if (types.length === 0 || observerId === targetId) return;
  const k = ((state.knowledge[observerId] ??= {})[targetId] ??= {});
  const seen = new Set(k.rulesSeen ?? []);
  for (const t of types) seen.add(t);
  k.rulesSeen = [...seen];
}

/** Whether a mage stands in mist (spec 8.2: mist hides ward rules, though not the mage). */
export function inMist(state: Encounter, c: Caster): boolean {
  return state.clouds.some((m) => m.kind === 'mist' && Math.hypot(m.position.x - c.position.x, m.position.y - c.position.y) < m.radius);
}

/**
 * The ward rules of `targetId` that `observerId` can read. Rules are shells anyone can see, except
 * on a mage in mist: then only rules the observer has scried (the wards layer) or seen answer a hit.
 */
export function readableWards(state: Encounter, observerId: string, targetId: string): { wards: Caster['wards']; hidden: number } {
  const t = state.casters.find((c) => c.id === targetId);
  if (!t) return { wards: [], hidden: 0 };
  if (observerId === targetId || !inMist(state, t) || knownLayers(state, observerId, targetId).has('wards')) return { wards: t.wards, hidden: 0 };
  const seen = new Set(state.knowledge[observerId]?.[targetId]?.rulesSeen ?? []);
  const wards = t.wards.filter((w) => seen.has(w.type));
  return { wards, hidden: t.wards.length - wards.length };
}

