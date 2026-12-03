/**
 * How the campaign ends depends on the hidden life debt (spec 6). Tiers are tuning values;
 * the text is data. The forest's note on the picker uses the same tiers.
 */
import { TUNING } from './tuning';

export type DebtTier = 'clean' | 'stained' | 'hollow';

export function debtTier(debt: number): DebtTier {
  const t = TUNING.life.debtTiers;
  if (debt >= t.hollow) return 'hollow';
  if (debt >= t.stained) return 'stained';
  return 'clean';
}

export const ENDINGS: Record<DebtTier, readonly string[]> = {
  clean: [
    'The Wildcaster is carried off the bridge by his own hedge mage, swearing. The villagers come down to the bank one at a time, then all at once.',
    'Hesper finds you by the pines. She looks at the trees a long while, every one of them green, and then at you.\n\n"Good," she says. That is all. It is enough.',
  ],
  stained: [
    'The Wildcaster is carried off the bridge by his own hedge mage, swearing. The villagers come down to the bank one at a time, then all at once.',
    'Hesper finds you by the pines. Some stand green. Some stand grey, and the villagers walk around those without knowing why.\n\n"It is a purse," she says. "It is not your purse. Remember the count." You do. You always will.',
  ],
  hollow: [
    'The Wildcaster is carried off the bridge by his own hedge mage, swearing. The villagers come down to the bank, slowly, and stop at the treeline.',
    'There are more grey trunks than green now, and the grass between the houses is straw. Hesper does not come to find you.\n\nYou know what the forest knows. The valley is safe. It is also quieter than it was, and that is yours.',
  ],
};

export function endingFor(debt: number): readonly string[] {
  return ENDINGS[debtTier(debt)];
}

/** A line for the picker when the forest has begun to pay (empty while the debt is low). */
export function forestNote(debt: number): string {
  switch (debtTier(debt)) {
    case 'clean':
      return '';
    case 'stained':
      return 'The pines by the river are thinner than they were.';
    case 'hollow':
      return 'Most of the forest stands grey. The villagers have stopped walking under it.';
  }
}
