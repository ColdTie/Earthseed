import { TUNING } from '../data/tuning';
import type { Caster, CastParams, Encounter, TargetRune, Vec2, VerbRune, WorldObject } from './types';
import type { ParsedSpell } from './parser';
import { distance } from './physics';
import { canSee } from './clouds';
import { isBurning } from './fire';

/** What a spell acts on: a thing, a mage, or the air at a spot. */
export type Bound =
  | { kind: 'object'; object: WorldObject }
  | { kind: 'caster'; caster: Caster }
  | { kind: 'point'; at: Vec2 };

export type BindResult = { ok: true; targets: Bound[] } | { ok: false; error: string };

export function boundId(b: Bound): string {
  return b.kind === 'object' ? b.object.id : b.kind === 'caster' ? b.caster.id : `air@${b.at.x.toFixed(2)},${b.at.y.toFixed(2)}`;
}

export function boundPosition(b: Bound): { x: number; y: number } {
  return b.kind === 'object' ? b.object.position : b.kind === 'caster' ? b.caster.position : b.at;
}

/** The target rune names fire: anything burning. */
export function isFireRune(rune: TargetRune | null): boolean {
  return !!rune && rune.matches.includes('fire');
}

/** The target rune names the air at a spot. */
export function isAirRune(rune: TargetRune | null): boolean {
  return !!rune && rune.matches.includes('air');
}

/**
 * Whether a spell's verbs can act on this object at all: gone things never,
 * your own jewelry never, and fixed or worn things can't be moved.
 * Acting on a fire moves the flames, not the thing burning.
 */
export function canAffect(o: WorldObject, casterId: string, verbs: readonly VerbRune[], asFire = false): boolean {
  if (o.destroyed) return false;
  if (o.wornBy === casterId) return false;
  if (asFire) return isBurning(o);
  const moves = verbs.some((v) => v.costModel === 'lift' || v.costModel === 'kinetic' || v.costModel === 'stop');
  if (moves && (o.fixed || o.wornBy)) return false;
  return true;
}

/** Whether a thing matches a target rune's words. */
export function matchesRune(rune: TargetRune, o: WorldObject): boolean {
  if (isFireRune(rune)) return isBurning(o);
  return rune.matches.includes(o.kind);
}

/** Where a spell is aimed: a picked spot, or the thing or mage named by `aimAt`. */
export function aimPoint(state: Encounter, params: Pick<CastParams, 'at' | 'aimAt'>): Vec2 | null {
  if (params.at) return params.at;
  if (!params.aimAt) return null;
  const c = state.casters.find((x) => x.id === params.aimAt);
  if (c) return c.position;
  const o = state.objects.find((x) => x.id === params.aimAt);
  return o ? o.position : null;
}

/** How a spell's modifiers scale its area. */
export function areaScale(spell: ParsedSpell): number {
  let k = 1;
  for (const m of spell.modifiers) {
    if (m.effect === 'wide') k *= TUNING.modifiers.wideScale;
    if (m.effect === 'narrow') k *= TUNING.modifiers.narrowScale;
  }
  return k;
}

/**
 * Match the spell's target rune to things in the world. With no explicit
 * targets, take the broadest reading: everything that matches within range and in
 * sight. `narrow` takes only the nearest; `wide` adds everything near a chosen target.
 */
export function bindTargets(
  state: Encounter,
  caster: Caster,
  spell: ParsedSpell,
  targetIds?: readonly string[],
  params: Pick<CastParams, 'at' | 'aimAt'> = {},
): BindResult {
  if (!spell.target) {
    if (targetIds && targetIds.length > 0) return { ok: false, error: 'This spell has no target rune.' };
    return { ok: true, targets: [] };
  }
  const rune = spell.target;
  for (const v of spell.verbs) {
    const why = rune.rejects?.[v.id];
    if (why) return { ok: false, error: why };
  }
  const range = TUNING.distance.maxRange;

  if (isAirRune(rune)) {
    const at = aimPoint(state, params);
    if (!at) return { ok: false, error: 'Pick a spot to aim at.' };
    if (distance(caster.position, at) > range) return { ok: false, error: 'That spot is out of range.' };
    return { ok: true, targets: [{ kind: 'point', at: { ...at } }] };
  }

  const asFire = isFireRune(rune);
  const visible = (b: Bound) => canSee(state, caster.position, boundPosition(b), boundId(b));
  const all: Bound[] = [
    ...state.objects
      .filter((o) => matchesRune(rune, o) && canAffect(o, caster.id, spell.verbs, asFire))
      .map((object): Bound => ({ kind: 'object', object })),
    ...(rune.matches.includes('caster')
      ? state.casters
          .filter((c) => c.id !== caster.id && c.knockedOut === null)
          .map((c): Bound => ({ kind: 'caster', caster: c }))
      : []),
  ].filter((b) => distance(caster.position, boundPosition(b)) <= range);
  // Worn things ride on their wearer: you see them if you see the wearer.
  const candidates = all.filter(visible);

  const narrow = spell.modifiers.some((m) => m.effect === 'narrow');
  const wide = spell.modifiers.some((m) => m.effect === 'wide');

  if (!targetIds || targetIds.length === 0) {
    if (candidates.length === 0) {
      const hidden = all.length > 0;
      return { ok: false, error: hidden ? `No ${rune.word} you can see: it is hidden in a cloud.` : `No ${rune.word} in range.` };
    }
    if (narrow) {
      const nearest = [...candidates].sort((a, b) => distance(caster.position, boundPosition(a)) - distance(caster.position, boundPosition(b)))[0]!;
      return { ok: true, targets: [nearest] };
    }
    return { ok: true, targets: candidates };
  }
  const chosen: Bound[] = [];
  for (const id of targetIds) {
    const hit = candidates.find((b) => boundId(b) === id);
    if (!hit) {
      const hidden = all.find((b) => boundId(b) === id);
      return { ok: false, error: hidden ? `You can't see that: it is hidden in a cloud.` : `${id} is not a valid ${rune.word} in range.` };
    }
    chosen.push(hit);
  }
  if (wide) {
    const r = TUNING.modifiers.wideRadius;
    for (const b of candidates) {
      if (chosen.includes(b)) continue;
      if (chosen.some((c) => distance(boundPosition(c), boundPosition(b)) <= r)) chosen.push(b);
    }
  }
  return { ok: true, targets: chosen };
}
