/**
 * The campaign (spec 8, 12): chapters, each a short run of adventures in order. Runes unlock
 * adventure by adventure, each introduced by that adventure's story pages (spec 8.3).
 */
export interface CampaignAdventure {
  /** A scenario id from `scenarios.ts`. */
  id: string;
  /** Runes this adventure introduces (available from here on in the campaign's order). */
  runes: readonly string[];
}

export interface ChapterDef {
  id: string;
  title: string;
  blurb: string;
  adventures: readonly CampaignAdventure[];
}

export const CAMPAIGN: readonly ChapterDef[] = [
  {
    id: 'ch1',
    title: 'Chapter 1 · The river village',
    blurb: 'Hesper teaches you the runes, and the secret. Then the Wildcasters come.',
    adventures: [
      { id: 'lesson', runes: ['lift', 'push', 'heat', 'cool', 'stop', 'block', 'stone', 'water', 'wood', 'metal', 'slowly'] },
      { id: 'burning-village', runes: ['grass', 'air', 'fire', 'wide', 'narrow'] },
    ],
  },
  {
    id: 'ch2',
    title: 'Chapter 2 · Guarded minds',
    blurb: 'The Wildcaster returns with a shielded mind and a gem at his throat.',
    adventures: [{ id: 'drive-off', runes: [] }],
  },
  {
    id: 'ch3',
    title: 'Chapter 3 · Close quarters',
    blurb: 'At arm’s length, a mind can be fought as well as a body.',
    adventures: [{ id: 'duel', runes: [] }],
  },
  {
    id: 'ch4',
    title: 'Chapter 4 · Longer rules',
    blurb: 'A Binder comes down from the hills, with wards that guard the ground and everything near him.',
    adventures: [{ id: 'binder', runes: [] }],
  },
  {
    id: 'ch5',
    title: 'Chapter 5 · The Hollowed',
    blurb: 'The Binder’s spirit wears him now. It waits for your spells and takes them apart.',
    adventures: [{ id: 'hollowed', runes: [] }],
  },
];

/** Every adventure in campaign order. */
export function campaignOrder(campaign: readonly ChapterDef[] = CAMPAIGN): CampaignAdventure[] {
  return campaign.flatMap((c) => [...c.adventures]);
}

/** Runes available in this adventure: everything introduced up to and including it. */
export function runesForAdventure(id: string, campaign: readonly ChapterDef[] = CAMPAIGN): string[] {
  const order = campaignOrder(campaign);
  const at = order.findIndex((a) => a.id === id);
  if (at < 0) return [...new Set(order.flatMap((a) => a.runes))];
  return [...new Set(order.slice(0, at + 1).flatMap((a) => a.runes))];
}

export function chapterOf(id: string, campaign: readonly ChapterDef[] = CAMPAIGN): ChapterDef | null {
  return campaign.find((c) => c.adventures.some((a) => a.id === id)) ?? null;
}
