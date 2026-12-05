import type { Actor, Arena, Vec2 } from '../engine/types';
import { TUNING } from './tuning';

/**
 * Mission 2, The Riverbank. Abel's family is pinned against the river by three soldiers.
 * Ground plane: x runs east, y runs north. The river fills the north edge of the tile.
 */
export const RIVERBANK_ARENA: Arena = {
  id: 'riverbank',
  minX: -9,
  maxX: 9,
  minY: -6,
  maxY: 6,
  riverBankY: 3.2,
  trees: [
    { id: 'oak', kind: 'oak', pos: { x: 1.0, y: 2.2 }, radius: 0.45 },
    { id: 'pineWest', kind: 'pine', pos: { x: -6.8, y: 1.6 }, radius: 0.35 },
    { id: 'pineSouth', kind: 'pine', pos: { x: 2.6, y: -4.4 }, radius: 0.35 },
    { id: 'pineEast', kind: 'pine', pos: { x: 7.6, y: -3.6 }, radius: 0.35 },
    { id: 'birch', kind: 'birch', pos: { x: -2.6, y: 2.4 }, radius: 0.3 },
  ],
  blockers: [],
  branchPos: { x: -4.1, y: -2.6 },
};

/**
 * The soldier who takes Abel for a Rider after the first blow and runs. He gets away and will
 * raise the alarm. He leaves by the east edge, clear of the trees and the family.
 */
export const RIVERBANK_RUNNER: { id: string; exit: Vec2 } = {
  id: 'spearman',
  exit: { x: 9.6, y: -0.9 },
};

const soldier = (id: string, name: string, x: number, y: number, facing: number): Actor => ({
  id,
  kind: 'soldier',
  name,
  pos: { x, y },
  facing,
  state: 'up',
  massKg: TUNING.soldier.massKg,
  strength: TUNING.soldier.hits,
  maxStrength: TUNING.soldier.hits,
  stun: 0,
});

const family = (id: string, name: string, x: number, y: number): Actor => ({
  id,
  kind: 'family',
  name,
  pos: { x, y },
  facing: Math.PI,
  state: 'up',
  massKg: 70,
  strength: 0,
  maxStrength: 0,
  stun: 0,
});

export function riverbankActors(): Actor[] {
  return [
    {
      id: 'abel',
      kind: 'abel',
      name: 'Abel',
      pos: { x: -4.6, y: -2.3 },
      facing: 0.3,
      state: 'up',
      massKg: 68,
      strength: TUNING.body.abelMax,
      maxStrength: TUNING.body.abelMax,
      stun: 0,
    },
    soldier('rearguard', 'the rear guard', -1.6, -0.4, 0.4),
    soldier('sergeant', 'the sergeant', 3.4, 0.9, 0.6),
    soldier('spearman', 'the young soldier', 4.6, -0.6, 0.9),
    family('father', 'Father', 6.6, 2.4),
    family('mother', 'Mother', 7.2, 1.7),
    family('sister', 'Mira', 6.1, 1.5),
  ];
}
