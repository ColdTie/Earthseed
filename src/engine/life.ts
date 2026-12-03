/**
 * Drawing life (spec 6). Only a caster who knows the secret can pay for a spell with the
 * life of a living thing beside them. Every draw makes a hidden roll for the source's death;
 * bigger draws kill more often. Everything drawn goes on a hidden life debt.
 */
import { ENEMY_PROFILES } from '../data/enemies';
import { TUNING } from '../data/tuning';
import type { Caster, Encounter, WorldObject } from './types';
import { distance } from './physics';
import { objectName, recordEvent } from './hazards';
import { next } from './rng';
import { log, vael } from './log';
import { canSee } from './world';

const L = TUNING.life;

/** A living thing with life left to draw. */
export function isAlive(o: WorldObject): boolean {
  return !!o.life && !o.withered && !o.destroyed && o.life.energy > 0;
}

/** Living things within reach of this caster, nearest first. */
export function lifeSources(state: Encounter, caster: Caster): WorldObject[] {
  return state.objects
    .filter((o) => isAlive(o) && distance(o.position, caster.position) <= L.drawRange + (o.radius ?? 0))
    .sort((a, b) => distance(a.position, caster.position) - distance(b.position, caster.position));
}

/** Why this caster cannot draw from this source right now (null if they can). */
export function drawProblem(state: Encounter, caster: Caster, sourceId: string): string | null {
  if (!caster.canDraw) return `${caster.name} does not know how to draw life.`;
  const o = state.objects.find((x) => x.id === sourceId);
  if (!o || !o.life) return 'That is not alive.';
  if (!isAlive(o)) return `The ${objectName(o)} has no life left.`;
  if (distance(o.position, caster.position) > L.drawRange + (o.radius ?? 0)) return `The ${objectName(o)} is too far to draw from.`;
  return null;
}

/** Chance the source dies when this much is drawn from it (shown in the preview as a warning, rolled hidden). */
export function deathChance(source: WorldObject, amount: number): number {
  if (!source.life || source.life.max <= 0) return 1;
  const share = Math.min(1, Math.max(0, amount) / source.life.max);
  return Math.min(1, L.deathBase + L.deathScale * Math.pow(share, L.deathPower));
}

/**
 * Draw up to `amount` from the source. Returns what was drawn and whether the source died.
 * Rolls the hidden death die, logs, records events and adds to the life debt.
 */
export function drawLife(state: Encounter, caster: Caster, source: WorldObject, amount: number): { drawn: number; died: boolean } {
  if (!source.life || !isAlive(source)) return { drawn: 0, died: false };
  const drawn = Math.min(source.life.energy, Math.max(0, amount));
  const chance = deathChance(source, drawn);
  source.life.energy -= drawn;
  state.lifeDebt += drawn;
  recordEvent(state, { type: 'draw', id: source.id, amount: drawn, by: caster.id });
  if (!state.drawnFrom.includes(source.id)) state.drawnFrom.push(source.id);
  const [roll, rng] = next(state.rng);
  state.rng = rng;
  const died = roll < chance || source.life.energy <= 0;
  if (died) {
    source.life.energy = 0;
    source.withered = true;
    state.livesTaken += 1;
    state.lifeDebt += L.debtPerDeath;
    recordEvent(state, { type: 'wither', id: source.id });
    log(state, caster.id, `${caster.name} draws ${vael(drawn)} from the ${objectName(source)}. The life leaves it: it withers.`);
  } else {
    log(state, caster.id, `${caster.name} draws ${vael(drawn)} from the ${objectName(source)}.`);
  }
  reactToDraw(state, caster);
  return { drawn, died };
}

/** Enemies who see a draw do not understand it (spec 6): each has a few lines, in order. */
export function reactToDraw(state: Encounter, caster: Caster): void {
  for (const c of state.casters) {
    if (c.side === caster.side || c.knockedOut || !canSee(state, c, caster)) continue;
    const lines = (c.profile && ENEMY_PROFILES[c.profile]?.confusion) || [];
    const seen = state.drawsSeen[c.id] ?? 0;
    state.drawsSeen[c.id] = seen + 1;
    const line = lines[Math.min(seen, lines.length - 1)];
    if (line) log(state, c.id, `${c.name} ${line}`);
  }
}

/**
 * The forest remembers (spec 6): before a fight, life debt carried in withers part of the map's
 * living things, chosen by a hidden roll, so sources grow scarcer the more has been taken.
 * Returns the ids withered. Nothing is logged: the player only sees grey trunks.
 */
export function applyLifeDebt(state: Encounter): string[] {
  const pool = state.objects.filter(isAlive);
  if (pool.length === 0 || state.lifeDebt <= 0) return [];
  const byDebt = Math.floor(state.lifeDebt / L.witherPerDebt);
  const count = Math.min(byDebt, Math.floor(pool.length * L.witherMaxShare));
  const withered: string[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const [r, rng] = next(state.rng);
    state.rng = rng;
    const [o] = pool.splice(Math.floor(r * pool.length), 1);
    if (!o?.life) continue;
    o.life.energy = 0;
    o.withered = true;
    withered.push(o.id);
  }
  return withered;
}
