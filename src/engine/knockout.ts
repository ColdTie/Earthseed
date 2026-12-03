import type { Caster, Encounter, EncounterResult, KnockoutReason, Side, Tile } from './types';
import { ENEMY_PROFILES } from '../data/enemies';
import { log } from './log';
import { dropObject } from './spells';
import { recordEvent } from './hazards';
import { goalResult } from './villagers';

export function isOffTile(tile: Tile, p: { x: number; y: number }): boolean {
  return Math.abs(p.x) > tile.width / 2 || Math.abs(p.y) > tile.depth / 2;
}

export function knockoutReason(state: Encounter, caster: Caster): KnockoutReason | null {
  if (caster.energy <= 0) return 'collapse';
  if (isOffTile(state.tile, caster.position)) return 'offTile';
  const flee = caster.profile ? ENEMY_PROFILES[caster.profile]?.fleeBelow : undefined;
  if (flee !== undefined && caster.energy < caster.maxEnergy * flee) return 'fled';
  return null;
}

/** Drop held spells when a caster goes down: whatever they held falls. */
function dropEverything(state: Encounter, caster: Caster): void {
  const held = caster.sustained.flatMap((s) => s.targetIds);
  caster.sustained = [];
  caster.installments = [];
  for (const id of held) {
    const o = state.objects.find((x) => x.id === id);
    if (o && o.heldBy === caster.id) dropObject(state, o, null);
  }
}

/** Mark newly knocked-out casters. Returns their ids. */
export function checkKnockouts(state: Encounter): string[] {
  const out: string[] = [];
  for (const c of state.casters) {
    if (c.knockedOut) continue;
    const reason = knockoutReason(state, c);
    if (!reason) continue;
    c.knockedOut = reason;
    dropEverything(state, c);
    out.push(c.id);
    if (reason === 'fled') recordEvent(state, { type: 'flee', id: c.id });
    const fate = reason === 'offTile' ? 'is pushed off the edge' : reason === 'fled' ? 'has had enough and flees into the forest' : state.lethal ? 'collapses and dies' : 'collapses';
    log(state, c.id, `${c.name} ${fate}.`);
  }
  return out;
}

export function sideStanding(state: Encounter, side: Side): boolean {
  return state.casters.some((c) => c.side === side && c.knockedOut === null);
}

/** Knockout result, if one side has nobody standing; or the goal's result in a rescue. */
export function encounterResult(state: Encounter): EncounterResult | null {
  const player = sideStanding(state, 'player');
  const enemy = sideStanding(state, 'enemy');
  if (state.goal) {
    if (!player) return { winner: 'enemy', reason: 'knockout' };
    return goalResult(state);
  }
  if (player && enemy) return null;
  return { winner: player ? 'player' : enemy ? 'enemy' : null, reason: 'knockout' };
}

/** Share of max energy a side has left; knocked-out casters count as empty. */
export function energyShare(state: Encounter, side: Side): number {
  const members = state.casters.filter((c) => c.side === side);
  const max = members.reduce((s, c) => s + c.maxEnergy, 0);
  const left = members.reduce((s, c) => s + (c.knockedOut ? 0 : c.energy), 0);
  return max > 0 ? left / max : 0;
}
