/**
 * Mind duels (spec 7.4) and breaking a mind (spec 6.2). At close range a caster meets another
 * mind: both sides commit energy at once (the defender's commit is hidden), strength is the
 * commit plus current Guard, the higher wins and both pay. The loser's intent is laid bare.
 * Once the player has learned it, a won duel also breaks the loser's mind for a few turns:
 * the player may then pay for spells from the broken mage's energy.
 */
import { TUNING } from '../data/tuning';
import { ENEMY_PROFILES } from '../data/enemies';
import type { Caster, Encounter } from './types';
import { guard } from './passives';
import { lowLine, spend } from './energy';
import { distance } from './physics';
import { next } from './rng';
import { log, vael } from './log';
import { recordEvent } from './hazards';
import { canSee } from './world';

const D = TUNING.duel;

/** Why this caster cannot start a mind duel with that one right now (null if it can). */
export function duelProblem(state: Encounter, actor: Caster, targetId: string): string | null {
  if (actor.id === targetId) return 'You cannot duel your own mind.';
  const t = state.casters.find((c) => c.id === targetId);
  if (!t) return `Unknown mage ${targetId}.`;
  if (t.side === actor.side) return "You won't duel an ally.";
  if (t.knockedOut) return `${t.name} is down.`;
  if (t.broken) return `${t.name}'s mind is already broken.`;
  if (!canSee(state, actor, t)) return `You cannot see ${t.name}.`;
  const d = distance(actor.position, t.position);
  if (d > D.reach) return `Too far for a mind duel (${d.toFixed(1)} m; get within ${D.reach} m).`;
  return null;
}

/** A side's strength: committed energy (in Guard units) plus current Guard. */
export function duelStrength(c: Caster, commit: number): number {
  return commit / D.joulesPerStrength + guard(c);
}

/**
 * How much an enemy mage commits when its mind is met: a share of what it can spare above its
 * low line, nudged by a hidden roll. Pure apart from the rng it returns.
 */
export function enemyCommit(state: Encounter, c: Caster): number {
  const profile = c.profile ? ENEMY_PROFILES[c.profile] : null;
  const share = profile?.duelShare ?? D.defaultEnemyShare;
  const spare = Math.max(0, c.energy - lowLine(c));
  const [r, rng] = next(state.rng);
  state.rng = rng;
  return Math.max(0, spare * share * (1 + D.wobble * (2 * r - 1)));
}

/**
 * Fight the duel. Both pay what they committed (Quick Recovery never applies). The loser's
 * intent is revealed to the winner; a tie reveals nothing. If the winner can break minds,
 * the loser's mind breaks for `breakTurns` of the winner's turns. Mutates `state`.
 */
export function mindDuel(state: Encounter, actor: Caster, target: Caster, commit: number): { winner: string | null; mine: number; theirs: number } {
  const theirCommit = target.profile ? enemyCommit(state, target) : target.pendingCommit ?? 0;
  const mine = duelStrength(actor, commit);
  const theirs = duelStrength(target, theirCommit);
  spend(actor, commit);
  spend(target, theirCommit);
  log(state, actor.id, `${actor.name} meets ${target.name}'s mind (${vael(commit)} against a hidden stake). ${actor.name} ${Math.round(mine)}, ${target.name} ${Math.round(theirs)}.`);
  const winner = mine > theirs ? actor : theirs > mine ? target : null;
  recordEvent(state, { type: 'duel', by: actor.id, target: target.id, winner: winner?.id ?? null });
  if (!winner) {
    log(state, null, 'Neither mind gives.');
    return { winner: null, mine, theirs };
  }
  const loser = winner === actor ? target : actor;
  const k = ((state.knowledge[winner.id] ??= {})[loser.id] ??= {});
  k.intentRound = state.round;
  k.trueIntentRound = state.round; // a won duel sees through a feint (spec 8.2)
  log(state, winner.id, `${loser.name}'s mind gives: ${winner === actor ? 'their intent is laid bare' : `${winner.name} reads ${loser.name}'s next move`}.`);
  if (loser.trueName && !k.name && Math.abs(mine - theirs) >= D.nameMargin) {
    k.name = true;
    log(state, winner.id, `${loser.name}'s mind gives up its name: ${loser.trueName}.`);
  }
  if (winner.canBreak) {
    loser.broken = { by: winner.id, turnsLeft: D.breakTurns };
    recordEvent(state, { type: 'break', id: loser.id, by: winner.id });
    log(state, winner.id, `${winner.name} breaks ${loser.name}'s mind: for ${D.breakTurns} turns ${loser.name}'s energy is ${winner.name}'s to spend.`);
  }
  return { winner: winner.id, mine, theirs };
}

/** Broken minds this caster may pay from right now (spec 6.2). */
export function brokenMinds(state: Encounter, caster: Caster): Caster[] {
  return state.casters.filter((c) => c.broken?.by === caster.id && !c.knockedOut && c.energy > 0);
}

/** A caster's broken mind heals one step at the start of each of its breaker's turns. */
export function tickBreaks(state: Encounter, breakerId: string): void {
  for (const c of state.casters) {
    if (!c.broken || c.broken.by !== breakerId) continue;
    c.broken.turnsLeft -= 1;
    if (c.broken.turnsLeft <= 0) {
      delete c.broken;
      log(state, c.id, `${c.name}'s mind closes again.`);
    }
  }
}
