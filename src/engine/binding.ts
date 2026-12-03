import { TUNING } from '../data/tuning';
import type { Caster, Encounter, VerbRune, WorldObject } from './types';
import type { ParsedSpell } from './parser';
import { distance } from './physics';
import { canSee } from './world';

export type Bound = { kind: 'object'; object: WorldObject } | { kind: 'caster'; caster: Caster };

export type BindResult = { ok: true; targets: Bound[] } | { ok: false; error: string };

export function boundId(b: Bound): string {
  return b.kind === 'object' ? b.object.id : b.caster.id;
}

export function boundPosition(b: Bound): { x: number; y: number } {
  return b.kind === 'object' ? b.object.position : b.caster.position;
}

/**
 * Whether a spell's verbs can act on this object at all: gone things never,
 * your own jewelry never, and fixed or worn things can't be moved.
 */
export function canAffect(o: WorldObject, casterId: string, verbs: readonly VerbRune[]): boolean {
  if (o.destroyed) return false;
  if (o.wornBy === casterId) return false;
  const moves = verbs.some((v) => v.costModel === 'lift' || v.costModel === 'stop');
  const pushes = verbs.some((v) => v.costModel === 'kinetic');
  if (moves && (o.fixed || o.wornBy)) return false;
  // Fixed things can't be pushed, but the fire on them can be steered.
  if (pushes && (o.wornBy || (o.fixed && !o.burning))) return false;
  return true;
}

/** Whether a target rune names this object: by kind, or `burning` for anything on fire. */
export function runeMatches(matches: readonly string[], o: WorldObject): boolean {
  if (matches.includes(o.kind)) return true;
  return matches.includes('burning') && !!o.burning && !o.destroyed;
}

/** `air` spells act on the air at the aim, not on a thing. */
export function isAirTarget(spell: ParsedSpell): boolean {
  return spell.target?.matches.includes('air') ?? false;
}

/**
 * Match the spell's target rune to things in the world. With no explicit
 * targets, take the broadest reading: everything that matches within range.
 */
export function bindTargets(
  state: Encounter,
  caster: Caster,
  spell: ParsedSpell,
  targetIds?: readonly string[],
): BindResult {
  if (!spell.target) {
    if (targetIds && targetIds.length > 0) return { ok: false, error: 'This spell has no target rune.' };
    return { ok: true, targets: [] };
  }
  if (isAirTarget(spell)) {
    if (targetIds && targetIds.length > 0) return { ok: false, error: 'The air is aimed at, not chosen.' };
    return { ok: true, targets: [] };
  }
  const matches = spell.target.matches;
  const range = TUNING.distance.maxRange;
  const candidates: Bound[] = [
    ...state.objects
      .filter((o) => runeMatches(matches, o) && canAffect(o, caster.id, spell.verbs))
      .map((object): Bound => ({ kind: 'object', object })),
    ...(matches.includes('caster')
      ? state.casters
          .filter((c) => c.id !== caster.id && c.knockedOut === null && canSee(state, caster, c))
          .map((c): Bound => ({ kind: 'caster', caster: c }))
      : []),
  ].filter((b) => distance(caster.position, boundPosition(b)) <= range);

  if (!targetIds || targetIds.length === 0) {
    if (candidates.length === 0) return { ok: false, error: `No ${spell.target.word} in range.` };
    return { ok: true, targets: candidates };
  }
  const chosen: Bound[] = [];
  for (const id of targetIds) {
    const hit = candidates.find((b) => boundId(b) === id);
    if (!hit) return { ok: false, error: `${id} is not a valid ${spell.target.word} in range.` };
    chosen.push(hit);
  }
  // `wide`: everything matching near the chosen targets comes along.
  if (spell.modifiers.some((m) => m.effect === 'wide')) {
    for (const b of candidates) {
      if (chosen.includes(b)) continue;
      if (chosen.some((c) => distance(boundPosition(c), boundPosition(b)) <= TUNING.world.wideRadius)) chosen.push(b);
    }
  }
  return { ok: true, targets: chosen };
}
