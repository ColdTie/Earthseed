/**
 * Hazard arenas (spec 8.2 item 8): conditions an encounter's ground and air impose, set as data per
 * scenario. Standing mist hides ward rules (`readableWards` in scry.ts); a gale shoves every mage at
 * the start of its turn; dead ground makes some runes fail (`deadGroundProblem` in world.ts).
 */
import type { Caster, Encounter } from './types';
import { TUNING } from '../data/tuning';
import { unit } from './geometry';
import { log } from './log';
import { recordEvent } from './hazards';
import { resolveHit, wardRule } from './wards';
import { shove } from './spells';

/** Place the arena's standing mist and set its gale before round 1. */
export function setUpArena(state: Encounter): void {
  const arena = state.arena;
  if (!arena) return;
  for (const m of arena.mist ?? []) {
    state.clouds.push({ id: `mist-${state.clouds.length + 1}`, kind: 'mist', position: { ...m.position }, radius: m.radius, rounds: TUNING.arena.standingRounds, standing: true });
  }
  if (arena.gale) state.wind = { dir: unit(arena.gale.dir.x, arena.gale.dir.y), rounds: 1, steady: true };
}

/**
 * The gale leans on a mage at the start of its turn: an air hit of `gale.energy`. A wind ward answers it
 * ("No wind moves me"); whatever gets through slides the mage downwind, toward edges and water.
 * A spell that turned the wind gives a lull until the gale comes back.
 */
export function galeAtTurnStart(state: Encounter, c: Caster): void {
  const gale = state.arena?.gale;
  if (!gale || !state.wind?.steady || c.knockedOut) return;
  const out = resolveHit(c, ['air'], gale.energy);
  for (const t of out.held) recordEvent(state, { type: 'ward', id: c.id, wardType: t, rule: wardRule(t), held: true });
  if (out.through <= 0) {
    if (out.held.length > 0) log(state, c.id, `The gale leans on ${c.name}: "${wardRule(out.held[0]!).replace(/\.$/, '')}" holds.`);
    return;
  }
  log(state, c.id, `The gale leans on ${c.name}.`);
  const dir = state.wind.dir;
  shove(state, c, { x: c.position.x - dir.x, y: c.position.y - dir.y }, out.through);
}
