/**
 * The world reacting by itself at the end of every round: villagers walk on,
 * fire spreads and burns down, smoke rises, clouds drift and thin.
 */
import type { Encounter } from './types';
import { endOfRoundBurn } from './hazards';
import { spreadFire } from './fire';
import { feedSmoke, tickClouds } from './clouds';
import { checkVillagers, moveVillagers } from './villagers';

export function endOfRoundWorld(state: Encounter): void {
  moveVillagers(state);
  tickClouds(state);
  spreadFire(state);
  endOfRoundBurn(state);
  feedSmoke(state);
  checkVillagers(state);
}
