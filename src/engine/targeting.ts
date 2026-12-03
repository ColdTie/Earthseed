import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry, type TargetRune } from '../data/runes';
import type { Encounter, VerbRune } from './types';
import { nextAllowed } from './parser';
import { distance } from './physics';
import { canAffect, runeMatches } from './binding';
import { canSee } from './world';

export interface TargetCandidate {
  id: string;
  kind: 'object' | 'caster';
  /** The target rune that names this thing. */
  runeId: string;
}

export interface Candidates {
  /** Things the spell can act on (glow teal). */
  targets: TargetCandidate[];
  /** Mages and objects a throw, a lift, a gust or a fog bank can be aimed at (glow amber). */
  aims: string[];
  /** The spell must be aimed (at a mage, an object or a point on the ground) before it can be cast. */
  needsAim: boolean;
  /** A click on the ground sets the aim point. */
  groundAim: boolean;
}

const NONE: Candidates = { targets: [], aims: [], needsAim: false, groundAim: false };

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
  const airTarget = chosen?.matches.includes('air') ?? false;

  const range = TUNING.distance.maxRange;
  const inRange = (p: { x: number; y: number }) => distance(caster.position, p) <= range;
  const targets: TargetCandidate[] = [];
  if (!airTarget) {
    for (const rune of targetRunes) {
      if (rune.matches.includes('air')) continue; // the air is aimed, not clicked
      for (const o of state.objects) {
        if (runeMatches(rune.matches, o) && canAffect(o, casterId, verbs) && inRange(o.position) && !targets.some((t) => t.id === o.id)) {
          targets.push({ id: o.id, kind: 'object', runeId: rune.id });
        }
      }
      if (rune.matches.includes('caster')) {
        for (const c of state.casters) {
          if (c.id !== casterId && c.knockedOut === null && inRange(c.position) && canSee(state, caster, c)) targets.push({ id: c.id, kind: 'caster', runeId: rune.id });
        }
      }
    }
  }

  const airPush = !chosen && verbs.some((v) => v.noTarget === 'air');
  const throws = verbs.some((v) => v.costModel === 'kinetic' || v.costModel === 'lift');
  const aimable = throws || airPush || airTarget;
  const foes = aimable ? state.casters.filter((c) => c.side !== caster.side && c.knockedOut === null && canSee(state, caster, c)).map((c) => c.id) : [];
  // Thrown things and water can also be aimed at what is burning, to douse it or feed it.
  const fires = throws && !airTarget ? state.objects.filter((o) => o.burning && !o.destroyed && inRange(o.position)).map((o) => o.id) : [];
  const aims = [...foes, ...fires];
  // An untargeted air push and any spell on the air must be aimed; so must a thrown thing, at a mage, an object or the ground.
  const needsAim = (airPush && verbs.every((v) => v.targets !== 'required')) || airTarget;
  return { targets, aims, needsAim, groundAim: aimable };
}
