import type { CastParams, Vec2, WardType } from '../engine/types';
import type { Candidates } from '../engine/targeting';
import type { SpellBuilder } from './spellBuilder';

export interface Targeting {
  targetIds: string[];
  aimAt: string | null;
  /** A point on the ground the spell is aimed at (instead of a mage or a thing). */
  aimPoint: Vec2 | null;
}

export const NO_TARGETING: Targeting = { targetIds: [], aimAt: null, aimPoint: null };

function targetRune(b: SpellBuilder): string | null {
  return b.runes.find((id) => b.registry.get(id)?.type === 'target') ?? null;
}

/**
 * A click on a scene candidate. Clicking a target with no target rune yet adds
 * the matching rune. Shift adds to the selection; clicking a chosen one removes it.
 */
export function clickCandidate(
  builder: SpellBuilder,
  t: Targeting,
  candidates: Candidates,
  id: string,
  shift: boolean,
): { builder: SpellBuilder; targeting: Targeting } {
  if (candidates.aims.includes(id) && !candidates.targets.some((c) => c.id === id)) {
    return { builder, targeting: { ...t, aimAt: t.aimAt === id ? null : id, aimPoint: null } };
  }
  const cand = candidates.targets.find((c) => c.id === id);
  if (!cand) return { builder, targeting: t };
  let b = builder;
  const chosen = targetRune(b);
  if (!chosen) {
    if (!b.canAdd(cand.runeId)) return { builder, targeting: t };
    b = b.add(cand.runeId);
  } else if (chosen !== cand.runeId) {
    return { builder, targeting: t };
  }
  const has = t.targetIds.includes(id);
  let ids: string[];
  if (shift) ids = has ? t.targetIds.filter((x) => x !== id) : [...t.targetIds, id];
  else ids = has && t.targetIds.length === 1 ? [] : [id];
  return { builder: b, targeting: { ...t, targetIds: ids } };
}

/** Keep the selection consistent after the spell changes. */
export function syncTargeting(before: SpellBuilder, after: SpellBuilder, t: Targeting, candidates: Candidates): Targeting {
  if (after.isEmpty) return NO_TARGETING;
  const ids = targetRune(before) === targetRune(after) ? t.targetIds.filter((id) => candidates.targets.some((c) => c.id === id)) : [];
  const aimAt = t.aimAt && candidates.aims.includes(t.aimAt) ? t.aimAt : null;
  const aimPoint = candidates.groundAim && !aimAt ? t.aimPoint : null;
  return { targetIds: ids, aimAt, aimPoint };
}

/** A click on the ground while a spell that can be aimed is being built. */
export function clickGround(t: Targeting, candidates: Candidates, p: Vec2): Targeting {
  if (!candidates.groundAim) return t;
  return { ...t, aimAt: null, aimPoint: { x: p.x, y: p.y } };
}

export function toParams(t: Targeting, power: number, wardType: WardType | null): CastParams {
  return {
    power,
    ...(t.targetIds.length > 0 ? { targetIds: [...t.targetIds] } : {}),
    ...(t.aimAt ? { aimAt: t.aimAt } : {}),
    ...(t.aimPoint && !t.aimAt ? { aimPoint: { ...t.aimPoint } } : {}),
    ...(wardType ? { wardType } : {}),
  };
}
