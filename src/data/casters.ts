import type { EncounterSetup } from '../engine/turns';
import { arenaObjects, arenaObstacles, arenaRiver } from '../world/layout';
import { VILLAGE } from './arenas/village';

/** Chapter 1 sample: the player against a Wildcaster and an add at the river bridge. */
export const SAMPLE_ENCOUNTER: EncounterSetup = {
  seed: 1337,
  lethal: false,
  tile: { width: VILLAGE.tile.width, depth: VILLAGE.tile.depth },
  casters: [
    { id: 'player', name: 'Wren', side: 'player', stats: { stores: 6, fitness: 5, mind: 6 }, position: VILLAGE.starts.player!, sword: true, canDraw: true, gems: [{ id: 'pommel-gem', energy: 18_000 }] },
    // True names (spec 6.3): the deepest thing scrying reaches, or what a crushed mind gives up.
    { id: 'wild', name: 'Wildcaster', side: 'enemy', stats: { stores: 5, fitness: 4, mind: 3 }, position: VILLAGE.starts.wild!, profile: 'wildcaster', trueName: 'Corvan Ashe' },
    { id: 'add', name: 'Hedge mage', side: 'enemy', stats: { stores: 3, fitness: 3, mind: 2 }, position: VILLAGE.starts.add!, profile: 'hedgeMage', trueName: 'Pell Tamsin' },
  ],
  objects: [
    ...arenaObjects(VILLAGE),
    // Worn metal: heating it is the efficient way to use heat (spec 4.4).
    // The sword: carved with protection runes that its pommel gem pays for.
    {
      id: 'player-sword', name: 'runed sword', kind: 'metal', material: 'iron', mass: 1.4, temperature: 34,
      position: { x: 0, y: 0 }, wornBy: 'player',
      wards: [
        { id: 'rune-heat', type: 'elemental', pool: 15_000, source: { kind: 'gem', gemId: 'pommel-gem' }, broken: false },
        { id: 'rune-bind', type: 'body', pool: 15_000, source: { kind: 'gem', gemId: 'pommel-gem' }, broken: false },
      ],
    },
    { id: 'player-bracelet', name: 'silver bracelet', kind: 'metal', material: 'silver', mass: 0.04, temperature: 34, position: { x: 0, y: 0 }, wornBy: 'player' },
    { id: 'wild-necklace', name: 'iron torc', kind: 'metal', material: 'iron', mass: 0.15, temperature: 34, position: { x: 0, y: 0 }, wornBy: 'wild' },
    { id: 'add-buckle', name: 'belt buckle', kind: 'metal', material: 'iron', mass: 0.09, temperature: 34, position: { x: 0, y: 0 }, wornBy: 'add' },
  ],
  river: arenaRiver(VILLAGE),
  obstacles: arenaObstacles(VILLAGE),
};

/** Scripted actions for the sample duel; actors without a scripted move pass. */
export const SAMPLE_SCRIPT = {
  prefight: [
    { casterId: 'player', wardType: 'solid', pool: 750_000 },
    { casterId: 'player', wardType: 'wind', pool: 350_000 },
    { casterId: 'wild', wardType: 'solid', pool: 900_000 },
    { casterId: 'add', wardType: 'thrown', pool: 450_000 },
  ],
} as const;
