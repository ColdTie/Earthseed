import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry, type TargetRune } from '../data/runes';
import type { Encounter, VerbRune } from './types';
import { nextAllowed } from './parser';
import { distance } from './physics';
import { canAffect, isAirRune, isFireRune, matchesRune } from './binding';
import { canSee } from './clouds';

export interface TargetCandidate {
  id: string;
  kind: 'object' | 'caster';
  /** The target rune that names this thing. */
  runeId: string;
}

export interface Candidates {
  /** Things the spell can act on (glow teal). */
  targets: TargetCandidate[];
  /** Mages a throw or an air push can be aimed at (glow amber). */
  aims: string[];
  /** An untargeted air push must be aimed before it can be cast. */
  needsAim: boolean;
  /** The spell can be aimed at a spot on the ground (the `air` target, a gust, where to hold a lift or throw a thing). */
  wantsSpot: boolean;
}

const NONE: Candidates = { targets: [], aims: [], needsAim: false, wantsSpot: false };

/**
 * What the player can click for the spell being built. Targets come from the
 * chosen target rune, or from every target rune that may come next.
 */
export function targetCandidates(
  state: Encounter,
  casterId: string,
  runes: readonly string[],
  registry: RuneRegistry = RUNE_REGISTRY,
): Candidates {
  const caster = state.casters.find((c) => c.id === casterId);
  if (!caster || runes.length === 0) return NONE;
  const defs = runes.map((id) => registry.get(id));
  if (defs.some((d) => !d)) return NONE;
  const verbs = defs.filter((d): d is VerbRune => d?.type === 'verb');
  if (verbs.length === 0) return NONE;

  const chosen = defs.find((d): d is TargetRune => d?.type === 'target') ?? null;
  const open = chosen ? [] : nextAllowed(runes, registry).map((id) => registry.get(id)).filter((r): r is TargetRune => r?.type === 'target');
  const targetRunes = chosen ? [chosen] : open;

  const range = TUNING.distance.maxRange;
  const inRange = (p: { x: number; y: number }) => distance(caster.position, p) <= range;
  const seen = (p: { x: number; y: number }, id: string) => canSee(state, caster.position, p, id);
  const targets: TargetCandidate[] = [];
  // Pushing or lifting: dry grass is not worth glowing for until you name it.
  const physicalOnly = verbs.every((v) => v.costModel === 'kinetic' || v.costModel === 'lift');
  for (const rune of targetRunes) {
    if (isAirRune(rune)) continue; // the air is picked as a spot, not a thing
    const asFire = isFireRune(rune);
    // Before a target rune is chosen, a burning thing glows as its own kind; pick "fire" to act on the flames.
    if (asFire && !chosen) continue;
    for (const o of state.objects) {
      if (physicalOnly && !chosen && o.kind === 'grass') continue;
      if (matchesRune(rune, o) && canAffect(o, casterId, verbs, asFire) && inRange(o.position) && seen(o.position, o.id) && !targets.some((t) => t.id === o.id)) {
        targets.push({ id: o.id, kind: 'object', runeId: rune.id });
      }
    }
    if (rune.matches.includes('caster')) {
      for (const c of state.casters) {
        if (c.id !== casterId && c.knockedOut === null && inRange(c.position) && seen(c.position, c.id)) targets.push({ id: c.id, kind: 'caster', runeId: rune.id });
      }
    }
  }

  const airPush = !chosen && verbs.some((v) => v.noTarget === 'air');
  const throws = verbs.some((v) => v.costModel === 'kinetic');
  const lifts = !!chosen && !isAirRune(chosen) && !isFireRune(chosen) && verbs.some((v) => v.costModel === 'lift');
  const aims = throws || airPush || lifts || (!!chosen && isAirRune(chosen) && throws)
    ? state.casters.filter((c) => c.side !== caster.side && c.knockedOut === null && seen(c.position, c.id)).map((c) => c.id)
    : [];
  const thrown = !!chosen && !isAirRune(chosen) && !isFireRune(chosen) && throws;
  const wantsSpot = (!!chosen && isAirRune(chosen)) || airPush || lifts || thrown;
  // An air push only exists while no target rune is chosen and no target is clicked.
  return { targets, aims, needsAim: (airPush && verbs.every((v) => v.targets !== 'required')) || (!!chosen && isAirRune(chosen)), wantsSpot };
}
