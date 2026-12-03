import type { EncounterSetup } from '../engine/turns';
import type { GoalDef, WardType } from '../engine/types';
import { SAMPLE_ENCOUNTER, SAMPLE_SCRIPT } from './casters';

/**
 * An adventure: a situation with a goal (spec 8.1). The scenario owns the
 * encounter setup, the goal and the clock. The player picks one on entry.
 */
export interface ScenarioDef {
  id: string;
  title: string;
  /** One line for the adventure card. */
  summary: string;
  /** Two or three lines of setup for the goal panel. */
  brief: string;
  goal: GoalDef;
  rounds: number;
  setup: EncounterSetup;
  /** The player's prefight wards (enemies set theirs from their profiles). */
  prefight: readonly { casterId: string; wardType: WardType; pool: number }[];
  /** The mentor's lesson: drawing life is allowed here before it is learned, and finishing it teaches it. */
  lesson?: boolean;
  /** Breaking a mind (spec 6.2) is known here before it is learned, and winning teaches it. */
  teachesBreak?: boolean;
  /** Story pages shown before the first round, and after the goal is met. */
  story?: readonly string[];
  epilogue?: readonly string[];
}

const LESSON_GOAL: GoalDef = { kind: 'draw', count: 2, text: 'Draw life from the grass, then from a pine' };
const CROSSING: GoalDef = { kind: 'villagersCross', count: 3, safe: { x: -7.5, y: 4.5 }, text: 'Get the villagers across the river' };
const ROUT: GoalDef = { kind: 'flee', casterId: 'wild', text: 'Make the Wildcaster flee' };
const DUEL: GoalDef = { kind: 'knockout', text: 'Knock out both enemy mages' };
const BINDING: GoalDef = { kind: 'knockout', text: 'Put down the Binder and his hedge mage' };
const HOLLOWING: GoalDef = { kind: 'knockout', text: 'Put down the Hollowed and the hedge mage' };

/** The first prototype: three villagers trapped on the far bank, a Wildcaster and a hedge mage in the way. */
export const BURNING_VILLAGE: ScenarioDef = {
  id: 'burning-village',
  title: 'The burning village',
  summary: 'Three villagers are trapped on the far bank. Get them over the bridge.',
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
  story: [
    'Smoke over the far bank. Hesper presses five new words into your hand before she goes for the children: grass, air, fire, and the shaping words wide and narrow.\n\n"The world does most of the work if you let it. Fire walks. Wind carries. Say less, aim better."',
  ],
};

/** Wear the Wildcaster down until he runs: a win by fear, not by knockout. */
export const DRIVE_OFF: ScenarioDef = {
  id: 'drive-off',
  title: 'Drive off the Wildcaster',
  summary: 'The Wildcaster has claimed the village. Make him run, with or without his hedge mage.',
  brief: 'The Wildcaster holds the far bank with a hedge mage at his side. Knocking him out is not the point: wear him down until he turns and runs for the edge of the tile. A mage who runs low flees on his own turn.',
  goal: ROUT,
  rounds: 12,
  setup: {
    ...SAMPLE_ENCOUNTER,
    goal: ROUT,
    rounds: 12,
    // Chapter 2 (spec 8.2): a shielded mind that scrying reads less of, and a gem that pays his wards.
    casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.id === 'wild' ? { ...c, mindShield: 0.6, gems: [{ id: 'wild-gem', energy: 1_500_000 }] } : c)),
  },
  prefight: SAMPLE_SCRIPT.prefight,
  story: [
    'The Wildcaster is back, and he has learned. There is a dull red stone at his throat now, and when you reach for his mind it is like pressing on a shut door.\n\n"Scry him if you like," Hesper says. "You will see less than before. And his wards are not his own to lose any more."',
  ],
};

/** The plain duel: no villagers, no clock worth speaking of, two mages to put down. */
export const THE_DUEL: ScenarioDef = {
  id: 'duel',
  title: 'The duel at the bridge',
  summary: 'No villagers, no tricks: knock out the Wildcaster and his hedge mage.',
  brief: 'A straight fight across the river. Both enemy mages must be down before the rounds run out. Find the hole in each ward, or go around it.',
  goal: DUEL,
  rounds: 14,
  setup: {
    ...SAMPLE_ENCOUNTER,
    goal: DUEL,
    rounds: 14,
    // Chapter 3 (spec 8.2): both mages feint; only a won mind duel shows their true move.
    casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.side === 'enemy' ? { ...c, feints: true } : c)),
  },
  prefight: SAMPLE_SCRIPT.prefight,
  teachesBreak: true,
  story: [
    'Hesper walks you to the bridge and stops at the near end.\n\n"When you are close enough to touch a mage, you are close enough to touch their mind. Meet it. Stake what you can spare: your stake and your Guard against theirs. The one who gives shows you their next move."',
    '"And if you win, Wren, you can do what I never taught anyone. Break them. For a few breaths their store is yours to spend as if it were a pine."\n\nShe does not say the rest. The forest keeps that count too.',
    '"One more thing. They have learned to lie. What you scry of their next move may be a feint. Only a mind that has given to yours tells the truth."',
  ],
};

/** The quiet scene where the old mentor teaches the secret (spec 6.1): no enemies, two draws. */
export const THE_LESSON: ScenarioDef = {
  id: 'lesson',
  title: "The mentor's lesson",
  summary: 'A quiet evening by the river. Old Hesper shows you where the energy really is.',
  brief: 'Nobody to fight. Build any spell, then choose what pays for it: the grass at your feet, or the pine beside you. Every living thing you draw from may die of it. Draw from two to finish the lesson.',
  goal: LESSON_GOAL,
  rounds: 8,
  setup: {
    ...SAMPLE_ENCOUNTER,
    casters: SAMPLE_ENCOUNTER.casters.filter((c) => c.id === 'player').map((c) => ({ ...c, position: { x: -6.6, y: -4.6 } })),
    villagers: [{ id: 'mentor', name: 'Old Hesper', position: { x: -7.7, y: -5.3 } }],
    goal: LESSON_GOAL,
    rounds: 8,
  },
  prefight: [],
  lesson: true,
  story: [
    'The village is quiet. Old Hesper sits on the bank with her feet in the river and does not look up when you arrive.\n"You spend yourself like a child spends coins," she says. "Sit."',
    '"Everything that lives is full of it. The grass. The beetles in the grass. That pine. You have been paying for your spells out of your own body because nobody told you there was another purse."\n\nShe lays a hand flat on the turf. The grass under it greys and curls.',
    '"Build a spell. Any spell. Then do not pay for it. Let the grass pay. Then the pine."\n\n"And Wren: feel it. If you ever stop feeling it, stop doing it."',
  ],
  epilogue: [
    'The pine stands as it stood, or it does not. Hesper watches your face, not the tree.\n\n"Now you know. Nobody else in this valley does, and the ones who see you do it will not understand what they saw. Keep it that way."',
    '"And keep count. The forest does."',
  ],
};

/** Chapter 4 (spec 8.2 ward specialists): a Binder whose rules guard the ground and everything near him. */
export const THE_BINDER: ScenarioDef = {
  id: 'binder',
  title: "The Binder's rules",
  summary: 'A Binder comes down from the hills. His rules are longer than any you have read.',
  brief: 'The Binder\u2019s wards cover more than his skin: fire at his feet will not touch him, and nothing standing near him answers your spells. Every rule still has a hole. Read them on the timeline.',
  goal: BINDING,
  rounds: 14,
  setup: {
    ...SAMPLE_ENCOUNTER,
    goal: BINDING,
    rounds: 14,
    casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.id === 'wild'
      ? { id: 'binder', name: 'Binder', side: 'enemy' as const, stats: { stores: 6, fitness: 3, mind: 5 }, position: c.position, profile: 'binder', trueName: 'Ismer Vale', mindShield: 0.3 }
      : c)),
    objects: SAMPLE_ENCOUNTER.objects.map((o) => (o.wornBy === 'wild' ? { ...o, id: 'binder-chain', name: 'binding chain', wornBy: 'binder' } : o)),
  },
  prefight: SAMPLE_SCRIPT.prefight.filter((w) => w.casterId !== 'wild'),
  story: [
    'The man who walks down to the ford wears grey, and a chain wound twice around his wrist. Hesper sees him from the bridge and goes very still.\n\n"A Binder. They write their rules long. Fire at his feet will not reach him. Nothing near him will move for you."',
    '"But a rule is a sentence, Wren, and every sentence ends somewhere. Read his on the timeline. Find where it stops."',
  ],
};

/** Chapter 5 (spec 8.2 counter casters): a Binder taken by a spirit, which holds counters and unpicks your spells. */
export const THE_HOLLOWED: ScenarioDef = {
  id: 'hollowed',
  title: 'The Hollowed',
  summary: 'The Binder’s spirit has taken its master. It waits for your spells, and unpicks them.',
  brief: 'The Hollowed holds counters: when the timeline says it is holding one, the next spell you aim at it may unravel mid-flight. A counter has a strength you cannot see without scrying. Bait it with something cheap, or overpower it.',
  goal: HOLLOWING,
  rounds: 14,
  setup: {
    ...SAMPLE_ENCOUNTER,
    goal: HOLLOWING,
    rounds: 14,
    casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.id === 'wild'
      ? { id: 'hollowed', name: 'Hollowed', side: 'enemy' as const, stats: { stores: 6, fitness: 4, mind: 4 }, position: c.position, profile: 'hollowed', trueName: 'Ismer Vale' }
      : c)),
    objects: SAMPLE_ENCOUNTER.objects.map((o) => (o.wornBy === 'wild' ? { ...o, id: 'hollowed-chain', name: 'broken chain', wornBy: 'hollowed' } : o)),
  },
  prefight: SAMPLE_SCRIPT.prefight.filter((w) => w.casterId !== 'wild'),
  story: [
    'The Binder comes back a week later. He walks wrong, as if someone else were learning his legs, and the chain on his wrist hangs broken.\n\nHesper does not go still this time. She goes pale. "That is not Ismer any more. The spirit he bound has turned the binding round."',
    '"It does not cast first. It waits, and when you cast it takes the spell apart in the air. But unpicking costs it, Wren, and it can only hold one. Spend a small spell to spring it, then the real one."',
  ],
};

export const SCENARIOS: readonly ScenarioDef[] = [THE_LESSON, BURNING_VILLAGE, DRIVE_OFF, THE_DUEL, THE_BINDER, THE_HOLLOWED];

/** The adventure with this id, or null. */
export function scenarioById(id: string | null | undefined): ScenarioDef | null {
  return SCENARIOS.find((s) => s.id === id) ?? null;
}
