/** Engine types. Pure data: no DOM, no Three.js. Positions are metres on the ground plane. */

export type RngState = [number, number, number, number];

export interface Vec2 {
  x: number;
  y: number;
}

export type ActorKind = 'abel' | 'soldier' | 'family';

/**
 * up: fighting. dazed: knocked flat for a round: loses its next turn, and any blow now knocks it out.
 * out: knocked out. swept: carried off by the river. fell: went over the bank. fled: ran off the
 * tile and got away. dead: killed.
 */
export type ActorState = 'up' | 'dazed' | 'out' | 'swept' | 'fell' | 'fled' | 'dead';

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
}

export interface Tree {
  id: string;
  pos: Vec2;
  radius: number;
}

export interface Arena {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** The river covers every point with y above this line. */
  riverBankY: number;
  trees: Tree[];
  branchPos: Vec2;
}

/** `rush`: a charge, covering up to `TUNING.soldier.rushStep` instead of a normal step. */
export type Intent =
  | { kind: 'advance'; actor: string; to: Vec2; rush?: boolean }
  | { kind: 'swing'; actor: string; at: Vec2; rush?: boolean }
  /** Runs for `to`, a point past the tile edge, and is gone. */
  | { kind: 'flee'; actor: string; to: Vec2 }
  | { kind: 'dazed'; actor: string }
  | { kind: 'threaten'; actor: string };

/** Story beats of the riverbank. */
export type Beat = 'intro' | 'firstStrike' | 'fight' | 'won' | 'lost';

export type Lesson = 'release' | 'push';

export interface FightState {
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
  rng: RngState;
}

export type Action =
  | { kind: 'pickUp' }
  | { kind: 'walk'; to: Vec2 }
  | { kind: 'strike'; target: string }
  | { kind: 'release' }
  | { kind: 'push'; target: string; force: number }
  | { kind: 'wait' };

export type ShoveOutcome = 'moved' | 'knockedDown' | 'tree' | 'collide' | 'river' | 'edge';

/** What happened, in order, for the renderer to play back. */
export type FightEvent =
  | { type: 'pickUp' }
  | { type: 'walk'; actor: string; from: Vec2; to: Vec2; run?: boolean }
  /** Runs from `from` toward `to`, past the tile edge, and leaves the scene. */
  | { type: 'flee'; actor: string; from: Vec2; to: Vec2 }
  | { type: 'shellForms' }
  | { type: 'shellReleased' }
  | { type: 'strike'; actor: string; target: string; shelled: boolean; result: ActorState }
  | { type: 'push'; target: string; from: Vec2; to: Vec2; outcome: ShoveOutcome; other?: string; knockout: boolean }
  | { type: 'swing'; actor: string; at: Vec2; hit: boolean; harm: number }
  | { type: 'drain'; amount: number; reason: 'shell' | 'cast' | 'strike' | 'harm' }
  | { type: 'say'; line: string }
  | { type: 'beat'; beat: Beat }
  /** Abel's turn begins: `turn` is the new turn number; `fight` whether the fight has started. */
  | { type: 'turn'; turn: number; fight: boolean };

export interface ActResult {
  state: FightState;
  events: FightEvent[];
}
