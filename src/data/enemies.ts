import type { WardType } from '../engine/types';

export type TemplateId = 'throwStone' | 'airPush' | 'heatMetal' | 'toppleTree' | 'burnWood' | 'douseFire' | 'coolFire' | 'block' | 'release' | 'wait';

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
  },
  hedgeMage: {
    id: 'hedgeMage',
    costWeight: 0.9,
    safety: 0.1,
    templates: ['throwStone', 'airPush', 'heatMetal', 'douseFire', 'coolFire', 'block', 'release', 'wait'],
    range: 'far',
    wards: [{ type: 'thrown', share: 0.9 }], // one plain rule with a findable hole
    flees: true,
  },
};
