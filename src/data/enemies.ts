import type { WardType } from '../engine/types';

export type TemplateId = 'throwStone' | 'airPush' | 'heatMetal' | 'toppleTree' | 'burnWood' | 'douseFire' | 'coolFire' | 'block' | 'release' | 'wait' | 'counter';

export interface EnemyProfile {
  id: string;
  /** How much it minds spending its own energy (1 = a joule spent is a joule lost). */
  costWeight: number;
  /** Extra share of max energy it keeps above its low line (added to the tuning default). */
  safety: number;
  /** What it knows how to do. */
  templates: TemplateId[];
  /** Where it likes to stand: close to its foes, or well back. */
  range: 'near' | 'far';
  /** Prefight wards: each takes a share of the ward budget. */
  wards: { type: WardType; share: number }[];
  /** Runs for the edge when nearly spent (spec 8.1: making an enemy flee is a goal). */
  flees: boolean;
  /** What it says when it sees the player draw life, the first time, the second, and after (spec 6). */
  confusion: readonly string[];
  /** Share of its spare energy it stakes when its mind is met in a duel (spec 7.4). */
  duelShare?: number;
}

export const ENEMY_PROFILES: Record<string, EnemyProfile> = {
  wildcaster: {
    id: 'wildcaster',
    costWeight: 0.7,
    safety: 0,
    templates: ['throwStone', 'airPush', 'heatMetal', 'toppleTree', 'burnWood', 'douseFire', 'coolFire', 'block', 'release', 'wait'],
    range: 'near',
    wards: [
      { type: 'solid', share: 0.6 },
      { type: 'elemental', share: 0.35 },
    ],
    flees: true,
    duelShare: 0.15,
    confusion: [
      'stares at the withering green: "What did you just do?"',
      'backs a step away: "That is not any magic I know."',
      'mutters a warding word and will not meet your eye.',
    ],
  },
  hedgeMage: {
    id: 'hedgeMage',
    costWeight: 0.9,
    safety: 0.1,
    templates: ['throwStone', 'airPush', 'heatMetal', 'douseFire', 'coolFire', 'block', 'release', 'wait'],
    range: 'far',
    wards: [{ type: 'thrown', share: 0.9 }], // one plain rule with a findable hole
    flees: true,
    duelShare: 0.1,
    confusion: [
      'gapes: "The grass... it went grey."',
      'whispers: "Lifesworn. You are one of them."',
      'keeps as far from the trees as the tile allows.',
    ],
  },
  /** A ward specialist (spec 8.2): long rules, a strong mind, and no running. */
  binder: {
    id: 'binder',
    costWeight: 0.8,
    safety: 0.05,
    templates: ['throwStone', 'airPush', 'heatMetal', 'burnWood', 'douseFire', 'coolFire', 'block', 'release', 'wait'],
    range: 'far',
    wards: [
      { type: 'keep', share: 0.5 },
      { type: 'hearth', share: 0.4 },
    ],
    flees: false,
    duelShare: 0.25,
    confusion: [
      'narrows his eyes: "So the old woman taught someone after all."',
      'says, very quietly: "The Order will want to know your name."',
      'begins a binding under his breath and does not finish it.',
    ],
  },
  /** A counter caster (spec 8.2): a Binder taken by a spirit, which waits for your spell and unpicks it. */
  hollowed: {
    id: 'hollowed',
    costWeight: 0.6,
    safety: 0.05,
    templates: ['throwStone', 'airPush', 'heatMetal', 'toppleTree', 'block', 'release', 'wait', 'counter'],
    range: 'near',
    wards: [
      { type: 'solid', share: 0.5 },
      { type: 'wind', share: 0.4 },
    ],
    flees: false,
    duelShare: 0.3,
    confusion: [
      'tilts its head the wrong way: "That is ours. That is how we eat."',
      'laughs in two voices.',
      'leans toward the trees, hungry.',
    ],
  },
};
