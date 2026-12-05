/** Engine types. Pure data: no DOM, no Three.js. Positions are metres on the ground plane. */

import type { WordId } from '../data/words';

export type RngState = [number, number, number, number];

export interface Vec2 {
  x: number;
  y: number;
}

/** Which mission a fight belongs to. The arena of each mission has the same id. */
export type MissionId = 'riverbank' | 'night';

export type ActorKind = 'abel' | 'soldier' | 'family' | 'mage';

/**
 * up: on his feet. asleep: lying asleep (the night camp). dazed: knocked flat for a round: loses its
 * next turn, and any blow now knocks it out. out: knocked out. swept: carried off by the river.
 * fell: went over the bank. fled: ran off the tile and got away. dead: killed.
 */
export type ActorState = 'up' | 'asleep' | 'dazed' | 'out' | 'swept' | 'fell' | 'fled' | 'dead';

export interface Actor {
  id: string;
  kind: ActorKind;
  name: string;
  pos: Vec2;
  /** Facing angle in radians (0 = +x). */
  facing: number;
  state: ActorState;
  massKg: number;
  /** Abel: strength in joules. Soldiers: hit points. Family: unused. */
  strength: number;
  maxStrength: number;
  /** Soldier turns left lying dazed. */
  stun: number;
  /**
   * Put to sleep by a spell that fell short of a deep sleep: Abel's turns until he wakes. Absent while
   * awake, and for a sleep that lasts till morning.
   */
  wakeIn?: number;
}

export type TreeKind = 'oak' | 'oldOak' | 'birch' | 'pine';

/** A tree. `radius` is its trunk: bodies stop against it, and it casts a lantern's shadow. */
export interface Tree {
  id: string;
  kind: TreeKind;
  pos: Vec2;
  radius: number;
}

/** Something low that stops a walker but casts no shadow: a fire pit, a bedroll with a sleeper on it. */
export interface Blocker {
  id: string;
  pos: Vec2;
  radius: number;
}

export interface Arena {
  id: MissionId;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** The river covers every point with y above this line; null where there is no river. */
  riverBankY: number | null;
  trees: Tree[];
  blockers: Blocker[];
  /** Where the fallen branch lies, if there is one to pick up. */
  branchPos: Vec2 | null;
}

/** `rush`: a charge, covering up to `TUNING.soldier.rushStep` instead of a normal step. */
export type Intent =
  | { kind: 'advance'; actor: string; to: Vec2; rush?: boolean }
  | { kind: 'swing'; actor: string; at: Vec2; rush?: boolean }
  /** Runs for `to`, a point past the tile edge, and is gone. */
  | { kind: 'flee'; actor: string; to: Vec2 }
  | { kind: 'dazed'; actor: string }
  | { kind: 'threaten'; actor: string };

/**
 * Story beats. The riverbank: intro, firstStrike, fight, then won or lost.
 * The night camp: asleep, hiding (the men walk in with the lantern), holding (they reached the fire
 * unseen and the gem holds the mage), then slept (the young soldier is asleep), broke (the hold ran
 * out first), caught (the lantern found Abel) or lost.
 */
export type Beat = 'intro' | 'firstStrike' | 'fight' | 'won' | 'lost' | 'asleep' | 'hiding' | 'holding' | 'slept' | 'broke' | 'caught';

export type Lesson = 'release' | 'push' | 'sleep' | 'lend';

export interface FightState {
  mission: MissionId;
  arena: Arena;
  actors: Actor[];
  /** Abel holds the branch. */
  hasBranch: boolean;
  /** The ward wrapped around the branch. Drains Abel each turn while on. */
  shellOn: boolean;
  /** Abel's turn number, from 1. */
  turn: number;
  /** Where Abel stood when his turn began: walking is measured from here. */
  turnStart: Vec2;
  /** Metres walked this turn. */
  walked: number;
  intents: Intent[];
  beat: Beat;
  unlocked: Lesson[];
  /** One-time lines already said. */
  spoken: string[];
  /** The night camp: stops along the track the men have walked. Unused at the riverbank. */
  stop: number;
  /** The night camp: Abel's turns the gem can still hold the mage; 0 when it holds no one. */
  hold: number;
  /** Abel has lent the gem strength this turn. */
  lent: boolean;
  rng: RngState;
}

export type Action =
  | { kind: 'pickUp' }
  | { kind: 'walk'; to: Vec2 }
  | { kind: 'strike'; target: string }
  | { kind: 'release' }
  | { kind: 'push'; target: string; force: number }
  /** The sleep spell; `force` (0 to 1) is the strength put in, from the lightest doze to the deepest sleep. */
  | { kind: 'sleep'; target: string; force: number }
  /** Lend the gem strength: its hold on the mage lasts one more turn. */
  | { kind: 'lend' }
  | { kind: 'wait' };

export type ShoveOutcome = 'moved' | 'knockedDown' | 'tree' | 'collide' | 'river' | 'edge';

/** What happened, in order, for the renderer to play back. */
export type FightEvent =
  | { type: 'pickUp' }
  | { type: 'walk'; actor: string; from: Vec2; to: Vec2; run?: boolean }
  /** Runs from `from` toward `to`, past the tile edge, and leaves the scene. */
  | { type: 'flee'; actor: string; from: Vec2; to: Vec2 }
  /** Abel wakes and gets up. */
  | { type: 'wake'; actor: string }
  /** The lantern finds Abel: `by` raises it toward him where he stands. */
  | { type: 'caught'; by: string; at: Vec2 }
  /** Abel says a spell's word as he casts it. */
  | { type: 'word'; word: WordId }
  /** The gem seizes `target`, mind to mind. */
  | { type: 'hold'; target: string }
  /** `target` breaks out of the gem's hold. */
  | { type: 'holdBroken'; target: string }
  /** Abel lends the gem `amount` joules of his strength. */
  | { type: 'lend'; amount: number }
  /** `target` falls asleep: for `wakeIn` of Abel's turns, or till morning when null. */
  | { type: 'sleep'; target: string; wakeIn: number | null }
  | { type: 'shellForms' }
  | { type: 'shellReleased' }
  | { type: 'strike'; actor: string; target: string; shelled: boolean; result: ActorState }
  | { type: 'push'; target: string; from: Vec2; to: Vec2; outcome: ShoveOutcome; other?: string; knockout: boolean }
  | { type: 'swing'; actor: string; at: Vec2; hit: boolean; harm: number }
  | { type: 'drain'; amount: number; reason: 'shell' | 'cast' | 'strike' | 'harm' | 'lend' }
  | { type: 'say'; line: string }
  | { type: 'beat'; beat: Beat }
  /**
   * Abel's turn begins: `turn` is the new turn number; `fight` whether the fight has started; `hold`
   * the turns the gem can still hold the mage, while it holds him.
   */
  | { type: 'turn'; turn: number; fight: boolean; hold?: number };

export interface ActResult {
  state: FightState;
  events: FightEvent[];
}
