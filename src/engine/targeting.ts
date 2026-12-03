import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry, type TargetRune } from '../data/runes';
import type { Encounter, VerbRune } from './types';
import { nextAllowed } from './parser';
import { distance } from './physics';
import { canAffect } from './binding';

export interface TargetCandidate {
  id: string;
  kind: 'object' | 'caster';
  /** The target rune that names this thing. */
  runeId: string;
}

export interface Candidates {
  /** Things the spell can act on (glow teal). */
  targets: TargetCandidate[];
  /** Mages a throw, a lift or an air push can be aimed at (glow amber). */
  aims: string[];
  /** An untargeted air push must be aimed before it can be cast. */
  needsAim: boolean;
}

const NONE: Candidates = { targets: [], aims: [], needsAim: false };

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
  const targets: TargetCandidate[] = [];
  for (const rune of targetRunes) {
    for (const o of state.objects) {
      if (rune.matches.includes(o.kind) && canAffect(o, casterId, verbs) && inRange(o.position) && !targets.some((t) => t.id === o.id)) {
        targets.push({ id: o.id, kind: 'object', runeId: rune.id });
      }
    }
    if (rune.matches.includes('caster')) {
      for (const c of state.casters) {
        if (c.id !== casterId && c.knockedOut === null && inRange(c.position)) targets.push({ id: c.id, kind: 'caster', runeId: rune.id });
      }
    }
  }

  const airPush = !chosen && verbs.some((v) => v.noTarget === 'air');
  const throws = verbs.some((v) => v.costModel === 'kinetic' || v.costModel === 'lift');
  const aims = throws || airPush
    ? state.casters.filter((c) => c.side !== caster.side && c.knockedOut === null).map((c) => c.id)
    : [];
  // An air push only exists while no target rune is chosen and no target is clicked.
  return { targets, aims, needsAim: airPush && verbs.every((v) => v.targets !== 'required') };
}
