import type { Caster, Encounter, EncounterResult, KnockoutReason, Side, Tile } from './types';
import { log } from './log';
import { letGo } from './spells';

export function isOffTile(tile: Tile, p: { x: number; y: number }): boolean {
  return Math.abs(p.x) > tile.width / 2 || Math.abs(p.y) > tile.depth / 2;
}

export function knockoutReason(state: Encounter, caster: Caster): KnockoutReason | null {
  if (caster.energy <= 0) return 'collapse';
  if (isOffTile(state.tile, caster.position)) return 'offTile';
  return null;
}

/** Drop held spells when a caster goes down: whatever they held falls on whoever is beneath. */
export function dropEverything(state: Encounter, caster: Caster): void {
  const held = caster.sustained;
  caster.sustained = [];
  caster.installments = [];
  for (const s of held) letGo(state, caster, s.targetIds);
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
    const fate = reason === 'offTile' ? 'is pushed off the edge' : state.lethal ? 'collapses and dies' : 'collapses';
    log(state, c.id, `${c.name} ${fate}.`);
  }
  return out;
}

export function sideStanding(state: Encounter, side: Side): boolean {
  return state.casters.some((c) => c.side === side && c.knockedOut === null);
}

/** Knockout result, if one side has nobody standing. */
export function encounterResult(state: Encounter): EncounterResult | null {
  // A lesson or a trial may have no enemy side at all: then only the goal decides.
  if (!state.casters.some((c) => c.side === 'enemy') || !state.casters.some((c) => c.side === 'player')) return null;
  const player = sideStanding(state, 'player');
  const enemy = sideStanding(state, 'enemy');
  if (player && enemy) return null;
  const loser: Side | null = player ? 'enemy' : enemy ? 'player' : null;
  const fled = loser !== null && state.casters.filter((c) => c.side === loser).every((c) => c.knockedOut === 'fled');
  return { winner: player ? 'player' : enemy ? 'enemy' : null, reason: fled ? 'fled' : 'knockout' };
}

/** Share of max energy a side has left; knocked-out casters count as empty. */
export function energyShare(state: Encounter, side: Side): number {
  const members = state.casters.filter((c) => c.side === side);
  const max = members.reduce((s, c) => s + c.maxEnergy, 0);
  const left = members.reduce((s, c) => s + (c.knockedOut ? 0 : c.energy), 0);
  return max > 0 ? left / max : 0;
}
