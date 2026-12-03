import type { EncounterSetup } from '../engine/turns';
import { arenaObjects, arenaObstacles, arenaRiver } from '../world/layout';
import { VILLAGE } from './arenas/village';

/** Chapter 1 sample: the player against a Wildcaster and an add at the river bridge. */
export const SAMPLE_ENCOUNTER: EncounterSetup = {
  seed: 1337,
  lethal: false,
  tile: { width: VILLAGE.tile.width, depth: VILLAGE.tile.depth },
  casters: [
    { id: 'player', name: 'Wren', side: 'player', stats: { stores: 6, fitness: 5, mind: 6 }, position: VILLAGE.starts.player!, sword: true },
    { id: 'wild', name: 'Wildcaster', side: 'enemy', stats: { stores: 5, fitness: 4, mind: 3 }, position: VILLAGE.starts.wild!, profile: 'wildcaster' },
    { id: 'add', name: 'Hedge mage', side: 'enemy', stats: { stores: 3, fitness: 3, mind: 2 }, position: VILLAGE.starts.add!, profile: 'hedgeMage' },
  ],
  objects: arenaObjects(VILLAGE),
  river: arenaRiver(VILLAGE),
  obstacles: arenaObstacles(VILLAGE),
};

/** Scripted actions for the sample duel; actors without a scripted move pass. */
export const SAMPLE_SCRIPT = {
  prefight: [
    { casterId: 'player', wardType: 'object', pool: 15_000 },
    { casterId: 'wild', wardType: 'object', pool: 12_000 },
    { casterId: 'add', wardType: 'object', pool: 6_000 },
  ],
} as const;
