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

/** One thing the player can do to a thing they clicked first. */
export interface ThingAction {
  /** The runes of the spell (verb, then target rune). */
  runes: string[];
  /** The thing the spell acts on, if it is an object. */
  targetId?: string;
  /** A mage the spell is aimed at (a gust of air). */
  aimAt?: string;
  /** Not a spell: let go of this held spell (the thing falls). */
  release?: string;
  /** "lift the boulder", "cool the fire on the wooden bridge". */
  label: string;
}

/**
 * Object first: everything the caster's verbs can do to this thing, as ready-made
 * spells. Only what would work is offered: in range, in sight, and allowed by the
 * thing itself (the bridge can't be lifted; only a burning thing has a fire).
 */
export function actionsOn(state: Encounter, casterId: string, thingId: string, registry: RuneRegistry = RUNE_REGISTRY): ThingAction[] {
  const caster = state.casters.find((c) => c.id === casterId);
  if (!caster) return [];
  const verbs = [...registry.values()].filter((r): r is VerbRune => r.type === 'verb');
  const targetRunes = [...registry.values()].filter((r): r is TargetRune => r.type === 'target');
  const out: ThingAction[] = [];
  // Something you hold: drop it (on a mage, if it hangs over one).
  for (const s of caster.sustained) {
    if (s.fresh) continue; // raised this turn: it can fall next turn
    for (const id of s.targetIds) {
      const held = state.objects.find((o) => o.id === id);
      if (!held) continue;
      const over = state.casters.find((c) => c.id === thingId && Math.hypot(c.position.x - held.position.x, c.position.y - held.position.y) < TUNING.reactions.dropRadius);
      if (id === thingId || over) out.push({ runes: [], release: s.id, label: `drop the ${held.name ?? held.id}${over ? ` on ${over.name}` : ''}` });
    }
  }

  // Yourself: a ward.
  if (thingId === casterId) {
    for (const v of verbs) if (v.noTarget === 'ward') out.push({ runes: [v.id], label: `${v.word}: set a ward on yourself` });
    return out;
  }
  // Another mage: a gust of air at them.
  const mage = state.casters.find((c) => c.id === thingId);
  if (mage) {
    if (mage.knockedOut !== null || !canSee(state, caster.position, mage.position, mage.id)) return out;
    for (const v of verbs) if (v.noTarget === 'air') out.push({ runes: [v.id], aimAt: mage.id, label: `${v.word} the air at ${mage.name}` });
    return out;
  }
  const o = state.objects.find((x) => x.id === thingId);
  if (!o || o.destroyed || o.wornBy) return out;
  if (distance(caster.position, o.position) > TUNING.distance.maxRange || !canSee(state, caster.position, o.position, o.id)) return out;
  const name = o.name ?? o.id;
  // A burning thing: its fire first (that is usually the point), then the thing itself.
  // Heating a fire that already burns is left out: it only clutters the list.
  const fire = targetRunes.find((t) => isFireRune(t));
  if (fire && matchesRune(fire, o)) {
    for (const v of verbs) {
      if (v.noTarget === 'ward' || v.costModel === 'lift' || (v.costModel === 'thermal' && (v.heatSign ?? 1) > 0)) continue;
      out.push({ runes: [v.id, fire.id], targetId: o.id, label: `${v.word} the fire on the ${name}` });
    }
  }
  for (const v of verbs) {
    if (v.noTarget === 'ward') continue;
    const rune = targetRunes.find((t) => !isAirRune(t) && !isFireRune(t) && matchesRune(t, o) && canAffect(o, casterId, [v]));
    if (rune) out.push({ runes: [v.id, rune.id], targetId: o.id, label: `${v.word} the ${name}` });
  }
  return out;
}
