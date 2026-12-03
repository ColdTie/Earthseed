import type { WardType } from '../engine/types';

export type TemplateId =
  | 'throwStone' | 'airPush' | 'toppleTree' | 'burnWood' | 'burnBridge' | 'igniteGrass' | 'block' | 'release' | 'wait';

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
  /** Flees the field once its energy falls below this share of max. */
  fleeBelow?: number;
  /** Notices things held up over its head and steps out from under them. */
  looksUp?: boolean;
}

export const ENEMY_PROFILES: Record<string, EnemyProfile> = {
  /** The burning village: a raider who wants the village to burn and nobody to get out. Self-taught; never looks up. */
  raider: {
    id: 'raider',
    costWeight: 0.7,
    safety: 0,
    templates: ['burnBridge', 'igniteGrass', 'airPush', 'throwStone', 'block', 'release', 'wait'],
    range: 'near',
    wards: [
      { type: 'object', share: 0.5 },
      { type: 'elemental', share: 0.3 },
    ],
    fleeBelow: 0.6,
    looksUp: false,
  },
  wildcaster: {
    id: 'wildcaster',
    costWeight: 0.7,
    safety: 0,
    templates: ['throwStone', 'airPush', 'toppleTree', 'burnWood', 'block', 'release', 'wait'],
    range: 'near',
    wards: [
      { type: 'object', share: 0.6 },
      { type: 'elemental', share: 0.35 },
    ],
  },
  hedgeMage: {
    id: 'hedgeMage',
    costWeight: 0.9,
    safety: 0.1,
    templates: ['throwStone', 'airPush', 'block', 'release', 'wait'],
    range: 'far',
    wards: [{ type: 'object', share: 0.9 }],
  },
};
