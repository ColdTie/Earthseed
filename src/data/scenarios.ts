import type { EncounterSetup } from '../engine/turns';
import type { GoalDef, WardType } from '../engine/types';
import { SAMPLE_ENCOUNTER, SAMPLE_SCRIPT } from './casters';

/** A situation with a goal (spec 8.1). The scenario owns the encounter setup, the goal and the clock. */
export interface ScenarioDef {
  id: string;
  title: string;
  /** Two or three lines of setup for the goal panel. */
  brief: string;
  goal: GoalDef;
  rounds: number;
  setup: EncounterSetup;
  /** The player's prefight wards (enemies set theirs from their profiles). */
  prefight: readonly { casterId: string; wardType: WardType; pool: number }[];
}

const CROSSING: GoalDef = { kind: 'villagersCross', count: 3, safe: { x: -7.5, y: 4.5 }, text: 'Get the villagers across the river' };

/** The first prototype: three villagers trapped on the far bank, a Wildcaster and a hedge mage in the way. */
export const BURNING_VILLAGE: ScenarioDef = {
  id: 'burning-village',
  title: 'The burning village',
  brief: 'Three villagers hide behind the north-east house. Get them across the river before the Wildcaster and his hedge mage stop them. They will not pass a fire, and they cower from any mage who can see them.',
  goal: CROSSING,
  rounds: 10,
  setup: {
    ...SAMPLE_ENCOUNTER,
    goal: CROSSING,
    rounds: 10,
    villagers: [
      { id: 'villager-1', name: 'Ada the miller', position: { x: 7.4, y: 6.6 } },
      { id: 'villager-2', name: 'Tam', position: { x: 8.6, y: 7.0 } },
      { id: 'villager-3', name: 'old Bren', position: { x: 6.4, y: 7.3 } },
    ],
  },
  prefight: SAMPLE_SCRIPT.prefight,
};

export const SCENARIOS: readonly ScenarioDef[] = [BURNING_VILLAGE];
