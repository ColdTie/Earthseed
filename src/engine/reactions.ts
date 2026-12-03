/**
 * The world reacting by itself at the end of every round: villagers walk on,
 * fire spreads and burns down, smoke rises, clouds drift and thin.
 */
import type { Encounter } from './types';
import { TUNING } from '../data/tuning';
import { endOfRoundBurn } from './hazards';
import { spreadFire } from './fire';
import { feedSmoke, tickClouds } from './clouds';
import { checkVillagers, moveVillagers } from './villagers';

export function endOfRoundWorld(state: Encounter): void {
  moveVillagers(state);
  tickClouds(state);
  spreadFire(state);
  endOfRoundBurn(state);
  coolDown(state);
  feedSmoke(state);
  checkVillagers(state);
}

/**
 * Hot things that aren't burning give their heat back to the air: each round they close
 * a share of the gap to the air temperature. Water is left alone (ice stays frozen;
 * the encounter keeps its changes), and nothing colder than the air warms up.
 */
export function coolDown(state: Encounter): void {
  const R = TUNING.reactions;
  for (const o of state.objects) {
    if (o.burning || o.destroyed || o.material === 'water' || o.temperature <= R.airTemp) continue;
    o.temperature -= (o.temperature - R.airTemp) * R.coolShare;
  }
}
