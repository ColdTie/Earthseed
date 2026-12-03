import type { RuneDef, VerbRune, TargetRune, ModifierRune } from '../data/runes';
import type { WardType, HitTag } from '../data/wards';

export type { RuneDef, VerbRune, TargetRune, ModifierRune, WardType, HitTag };

export interface Vec2 {
  x: number;
  y: number;
}

export type Side = 'player' | 'enemy';

export interface Stats {
  stores: number;
  fitness: number;
  mind: number;
}

/** Four 32-bit words of sfc32 state. */
export type RngState = [number, number, number, number];

export type WardSource = { kind: 'caster' } | { kind: 'gem'; gemId: string };

export interface Ward {
  id: string;
  type: WardType;
  pool: number; // J left in the ward's own strength pool
  source: WardSource;
  broken: boolean;
}

export interface Gem {
  id: string;
  energy: number; // J stored
}

export interface ReboundState {
  wasDrained: boolean;
  activeTurns: number; // own turns of boost left
  cooldownTurns: number; // own turns until it can trigger again
}

/** A held spell (lift) that drains every turn until released. */
export interface Sustained {
  id: string;
  label: string;
  targetIds: string[];
  upkeep: number; // J per own turn
}

/** A `slowly` spell still being paid off. */
export interface Installment {
  id: string;
  label: string;
  perTurn: number;
  turnsLeft: number;
}

export type KnockoutReason = 'collapse' | 'offTile' | 'fled';

export interface Caster {
  id: string;
  name: string;
  side: Side;
  stats: Stats;
  energy: number;
  maxEnergy: number;
  /** Base waste multiplier; progression lowers it toward TUNING.waste.min. */
  waste: number;
  position: Vec2;
  wards: Ward[];
  gems: Gem[];
  rebound: ReboundState;
  sustained: Sustained[];
  installments: Installment[];
  knockedOut: KnockoutReason | null;
  /** Turns left Soaked (extra waste) after being dunked in the river. */
  soakedTurns: number;
  /** AI profile id for computer-controlled mages (see data/enemies). */
  profile?: string;
  /** Carries a sword (can strike at close range). */
  sword?: boolean;
  /** Knows the secret: can pay for spells with the life of living things (spec 6). */
  canDraw?: boolean;
  /** Has learned to break a mind: a won duel leaves the loser's energy open to spend (spec 6.2). */
  canBreak?: boolean;
  /** Mind broken by a won duel: whose, and for how many of their turns. */
  broken?: { by: string; turnsLeft: number };
  /** For a non-AI defender: what they will stake when their mind is met (hidden). */
  pendingCommit?: number;
  /** A mind shield (spec 8.2): extra Guard as a share of the base, so scrying shows less and duels cost more. */
  mindShield?: number;
  /** Feints (spec 8.2): its committed intent shows a decoy until a won mind duel shows the truth. */
  feints?: boolean;
  /** The true name (spec 6.3): learned by deep scrying or a crushing duel; spoken, some spells skip the wards. */
  trueName?: string;
  /** A held counter (spec 8.2 counter casters): unravels the next spell aimed at this mage, up to `pool` joules of it. */
  counter?: { pool: number };
}

/** What an AI mage has committed to do on its turn this round. */
export interface Intent {
  action: Action;
  /** A decoy (spec 8.2 feints): what scrying shows instead of the real move. */
  feint?: Action;
  round: number;
}

/** What one mage has learned about another by scrying. */
export interface Knowledge {
  /** Ward strength (for the whole fight). */
  wards?: boolean;
  /** Stats and passives (for the whole fight). */
  stats?: boolean;
  /** Energy, true for this round only. */
  energyRound?: number;
  /** Intent, true until the target acts. Scrying shows the feint if the target feints. */
  intentRound?: number;
  /** The true intent, from a won mind duel: sees through a feint. */
  trueIntentRound?: number;
  /** The true name is known (for the whole fight). */
  name?: boolean;
  /** Ward rules read off the log after they answered a hit (spec 8.2: in mist, this is how rules are learned). */
  rulesSeen?: WardType[];
}

export type Phase = 'solid' | 'liquid' | 'gas';

export interface WorldObject {
  id: string;
  /** Display name for the feed (falls back to the id). */
  name?: string;
  kind: string; // matched by target runes, e.g. 'stone', 'water'
  material: string; // key into MATERIALS
  mass: number; // kg
  temperature: number; // °C
  position: Vec2;
  height: number; // m above ground (lifted objects)
  speed: number; // m/s, for stop
  heldBy: string | null; // caster id holding it up
  /** Footprint radius (m), for standing on it (ice) and being near it (fire). */
  radius?: number;
  /** Fixed in place (the bridge): cannot be lifted, pushed or stopped. */
  fixed?: boolean;
  /** Standing height of something that topples when pushed (dead trees). */
  fallLength?: number;
  /** Worn by this caster (jewelry); moves with them. */
  wornBy?: string;
  /** Rounds left burning. */
  burning?: number;
  /** Burned away or otherwise gone for the rest of the encounter. */
  destroyed?: boolean;
  /** Who set it alight (their side is credited with the fire's harm). */
  ignitedBy?: string;
  /** Protection runes carved into a warded item (the sword), paid by its wearer's gem. */
  wards?: Ward[];
  /** A strip of the river: freezes into a crossing, lifts as a wall, never moves. */
  river?: boolean;
  /** Rounds left as a hot plate (heated stone nobody steps on). */
  hotRounds?: number;
  /** A living thing: energy that can be drawn (spec 6). */
  life?: { energy: number; max: number };
  /** Its life was drawn to death. */
  withered?: boolean;
}

/** A bank of fog, a plume of steam or smoke. Blocks sight; drifts with the wind; thins out. */
export interface Cloud {
  id: string;
  /** `mist` is an arena's standing mist (spec 8.2 hazard arenas): thin enough to see through, thick enough to hide ward rules. */
  kind: 'fog' | 'steam' | 'smoke' | 'mist';
  position: Vec2;
  radius: number;
  rounds: number;
  /** An arena's standing cloud: it neither drifts nor thins with the rounds (a gust still thins it). */
  standing?: boolean;
}

/** The wind: set by pushing air, it carries clouds and leans fire spread for a few rounds. */
export interface Wind {
  dir: Vec2;
  rounds: number;
  /** An arena's gale: never drops, and shoves every mage at the start of its turn. */
  steady?: boolean;
}

/** Hazard arenas (spec 8.2 item 8): conditions an encounter's ground and air impose. Data, set per scenario. */
export interface ArenaHazards {
  /** Standing mist: mages inside it can be seen, but their ward rules cannot be read until scried or answered. */
  mist?: { position: Vec2; radius: number }[];
  /** A steady gale: sets the wind for the whole fight and shoves every mage downwind at the start of its turn (an air hit). */
  gale?: { dir: Vec2; energy: number };
  /** Dead ground: these runes fail for a caster standing in it and on anything in it. `why` is said when they do. */
  deadGround?: { id: string; position: Vec2; radius: number; runes: string[]; why: string }[];
}

/** Things that happened during one step, for previews, animation and floating numbers. */
export type CastEvent =
  | { type: 'plunge'; id: string; entry: Vec2 }
  | { type: 'topple'; id: string; base: Vec2; direction: Vec2 }
  | { type: 'ignite'; id: string }
  | { type: 'hit'; id: string; energy: number; ward: number; broke: boolean }
  /** A ward rule met a hit (held) or had a hole the hit went through (passed). */
  | { type: 'ward'; id: string; wardType: WardType; rule: string; held: boolean }
  /** A hit spoken with the victim's true name: the wards did not answer. */
  | { type: 'named'; id: string }
  /** A spell on this object was stopped by a ward specialist's rule (`by` holds the ward). */
  | { type: 'kept'; id: string; by: string }
  /** A held counter met a spell: it unravelled (`cancelled`), or broke under it. */
  | { type: 'counter'; by: string; caster: string; cancelled: boolean; spent: number }
  | { type: 'drop'; id: string; onto: string | null }
  | { type: 'cloud'; id: string; kind: Cloud['kind'] }
  | { type: 'gust'; at: Vec2; dir: Vec2 }
  | { type: 'douse'; id: string }
  /** A strip of river held still (spec 3.4). */
  | { type: 'hold'; id: string }
  /** A held river let go: the surge runs over these strips. */
  | { type: 'surge'; ids: string[] }
  /** Life drawn from a living thing, and a source drawn to death. */
  | { type: 'draw'; id: string; amount: number; by: string }
  | { type: 'wither'; id: string }
  /** A mind duel: who started it, whose mind was met, who won (null for a tie). */
  | { type: 'duel'; by: string; target: string; winner: string | null }
  /** A mind broken by a won duel. */
  | { type: 'break'; id: string; by: string };

/** The river and the bridge that crosses it. */
export interface RiverInfo {
  points: Vec2[];
  /** A mage within this distance of the centre line is in the water. */
  halfWidth: number;
  bridge: { id: string; center: Vec2; halfLength: number; halfWidth: number } | null;
}

export interface Tile {
  /** The tile is a rectangle centred on the origin. */
  width: number; // x extent
  depth: number; // y extent
}

export interface LogEntry {
  round: number;
  actor: string | null;
  text: string;
}

export interface EncounterResult {
  winner: Side | null;
  reason: 'knockout' | 'energyLead' | 'harmLead' | 'goal' | 'goalFailed' | 'fled' | 'draw';
}

/** A villager: not a caster, just someone who needs to get somewhere. */
export type VillagerState = 'waiting' | 'crossing' | 'safe' | 'hurt';
export interface Villager {
  id: string;
  name: string;
  position: Vec2;
  state: VillagerState;
}

/** The scenario's goal (spec 8.1). Damage is never the score. */
export type GoalDef =
  | { kind: 'villagersCross'; count: number; safe: Vec2; text: string }
  | { kind: 'flee'; casterId: string; text: string }
  | { kind: 'knockout'; text: string }
  /** The mentor's lesson: draw life from this many living things. */
  | { kind: 'draw'; count: number; text: string };

export interface Encounter {
  seed: number;
  rng: RngState;
  phase: 'prefight' | 'combat' | 'over';
  lethal: boolean;
  tile: Tile;
  casters: Caster[];
  objects: WorldObject[];
  river: RiverInfo | null;
  /** Initiative order of caster ids. */
  order: string[];
  initiative: Record<string, number>;
  turnIndex: number;
  round: number;
  suddenDeath: boolean;
  wardBudgetSpent: Record<string, number>;
  result: EncounterResult | null;
  log: LogEntry[];
  nextId: number;
  /** Each AI mage's intent for the current round. */
  intents: Record<string, Intent>;
  /** knowledge[observer][target]. */
  knowledge: Record<string, Record<string, Knowledge>>;
  /** The turn in which the current actor last scried (once per turn). */
  scried: { round: number; turnIndex: number } | null;
  /** Where the current actor stood when its turn began (moves are measured from here). */
  turnStart: { casterId: string; position: Vec2 } | null;
  /** Solid footprints nobody can walk through (houses). */
  obstacles: Obstacle[];
  /** Harm each side has dealt (energy and ward strength taken from the other side), for the round-3 decision. */
  harm: Record<Side, number>;
  /** What happened during the last step (hits, plunges, topples). */
  events: CastEvent[];
  /** Fog, steam and smoke in the air. */
  clouds: Cloud[];
  wind: Wind | null;
  /** The arena's standing hazards, if any (spec 8.2). */
  arena: ArenaHazards | null;
  villagers: Villager[];
  goal: GoalDef | null;
  /** The encounter ends after this many rounds (the goal failed, or harm decides).*/
  roundLimit: number;
  /** Each mage's last action, so enemies vary their moves. */
  lastActions: Record<string, Action>;
  /** Hidden life debt: everything drawn this encounter plus what was carried in, and lives taken. */
  lifeDebt: number;
  livesTaken: number;
  /** How many draws each enemy has witnessed (their confusion grows). */
  drawsSeen: Record<string, number>;
  /** Living things the player has drawn from this encounter, in order. */
  drawnFrom: string[];
}

/** A rotated rectangle on the tile. */
export interface Obstacle {
  center: Vec2;
  halfX: number;
  halfY: number;
  rotation: number; // radians, counter-clockwise in tile coordinates
}

/** Settings chosen alongside the runes (power slider, aim, ward type). */
export interface CastParams {
  /** Power slider, 0..1. */
  power: number;
  /** Explicit targets. Omit for the broadest reading (every match in range). */
  targetIds?: string[];
  /** Caster or object the spell is aimed at (throw destination, air push target, where a lift carries its load). */
  aimAt?: string;
  /** A point on the ground to aim at instead (where fog forms, a gust blows, a load hangs). */
  aimPoint?: Vec2;
  /** Ward type for `block`. */
  wardType?: WardType;
  /** The caster's own name for this spell (a signature spell, spec 4.8): shown in the log beside its words. */
  name?: string;
  /** Pay from the life of this living thing, or the energy of a mage whose mind is broken, instead of the body (spec 6). The source may die. */
  drawFrom?: string;
}

export type Action =
  | { type: 'setWard'; casterId: string; wardType: WardType; pool: number; gemId?: string }
  | { type: 'beginCombat' }
  | { type: 'cast'; casterId: string; runes: string[]; params: CastParams }
  | { type: 'release'; casterId: string; sustainedId: string }
  | { type: 'pass'; casterId: string }
  | { type: 'strike'; casterId: string; targetId: string }
  | { type: 'scry'; casterId: string; targetId: string; spend: number }
  /** Hold a counter until this mage's next turn (spec 8.2): the next spell aimed at it unravels if `pool` covers it. The turn's action. */
  | { type: 'counter'; casterId: string; pool: number }
  /** Meet another mind at close range, staking `commit` joules (spec 7.4). The turn's action. */
  | { type: 'duel'; casterId: string; targetId: string; commit: number }
  | { type: 'move'; casterId: string; to: Vec2 }
  /** Run for the nearest edge and leave the field (enemies that have had enough). */
  | { type: 'flee'; casterId: string };

export type StepResult = { ok: true; state: Encounter } | { ok: false; error: string };
