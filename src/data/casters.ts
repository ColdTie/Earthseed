import type { EncounterSetup } from '../engine/turns';

/** Chapter 1 sample: the player against a Wildcaster and an add at the river bridge. */
export const SAMPLE_ENCOUNTER: EncounterSetup = {
  seed: 1337,
  lethal: false,
  tile: { width: 24, depth: 16 },
  casters: [
    { id: 'player', name: 'Wren', side: 'player', stats: { stores: 6, fitness: 5, mind: 6 }, position: { x: -6, y: 0 } },
    { id: 'wild', name: 'Wildcaster', side: 'enemy', stats: { stores: 5, fitness: 4, mind: 3 }, position: { x: 7, y: 1 } },
    { id: 'add', name: 'Hedge mage', side: 'enemy', stats: { stores: 3, fitness: 3, mind: 2 }, position: { x: 5, y: -4 } },
  ],
  objects: [
    { id: 'boulder-1', kind: 'stone', material: 'stone', mass: 400, temperature: 12, position: { x: -2, y: 3 } },
    { id: 'rock-1', kind: 'stone', material: 'stone', mass: 15, temperature: 12, position: { x: -4, y: -1 } },
    { id: 'rock-2', kind: 'stone', material: 'stone', mass: 12, temperature: 12, position: { x: 4, y: 2 } },
    { id: 'puddle-1', kind: 'water', material: 'water', mass: 2, temperature: 8, position: { x: -5, y: 2 } },
    { id: 'barrel-1', kind: 'water', material: 'water', mass: 60, temperature: 8, position: { x: 3, y: -2 } },
  ],
};

/** Scripted actions for the sample duel; actors without a scripted move pass. */
export const SAMPLE_SCRIPT = {
  prefight: [
    { casterId: 'player', wardType: 'object', pool: 15_000 },
    { casterId: 'wild', wardType: 'object', pool: 12_000 },
    { casterId: 'add', wardType: 'object', pool: 6_000 },
  ],
} as const;
