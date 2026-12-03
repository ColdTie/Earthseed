import type { RuneDef, VerbRune, TargetRune, ModifierRune } from '../data/runes';
import type { WardType, Threat } from '../data/wards';

export type { RuneDef, VerbRune, TargetRune, ModifierRune, WardType, Threat };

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
  /** Raised this turn: it can't be let go until the caster's next turn (so a lift and drop is never instant). */
  fresh?: boolean;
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
}

/** What an AI mage has committed to do on its turn this round. */
export interface Intent {
  action: Action;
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
  /** Intent, true until the target acts. */
  intentRound?: number;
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
  /** Mass a heat or cool spell changes (a river's surface), when not the whole mass. */
  thermalMass?: number;
  /** A strip of river: frozen, it carries walkers; lifted away, the river refills it. */
  river?: boolean;
  /** Where it returns to after it falls (river water flows back into place). */
  home?: Vec2;
}

/** Smoke, steam or fog. Nobody can see into or through a cloud. */
export interface Cloud {
  id: string;
  kind: 'smoke' | 'steam' | 'fog';
  position: Vec2;
  radius: number;
  /** Rounds left before it thins away. */
  rounds: number;
  /** The fire that feeds it (smoke). */
  sourceId?: string;
}

/** A villager trying to get across the river to safety. Walks on its own at the end of each round. */
export interface Villager {
  id: string;
  name: string;
  position: Vec2;
  /** `home`: hasn't noticed yet; won't move until a beat sends them out. */
  status: 'home' | 'walking' | 'waiting' | 'safe' | 'lost';
  /** Why it is waiting, for the HUD. */
  note?: string;
}

/** What winning means when it isn't a knockout. */
export interface Goal {
  kind: 'rescue';
  /** Villagers that must reach safety. */
  needed: number;
  /** They must be safe by the end of this round. */
  rounds: number;
  /** West of this x, a villager is safe. */
  safeX: number;
}

/** Per-encounter numbers for hazards (energy scale differs between encounters). */
export interface WorldRules {
  fireDamage: number;
  scaldDamage: number;
  riverDamage: number;
  /** Energy lost per joule of a falling thing's impact. */
  fallFactor: number;
  /** Scales how far a shove slides a mage (1 = physics as is). */
  shoveFactor: number;
  /**
   * Squeeze physics into a share of the body: a spell costs anchor × (raw / anchor)^exponent.
   * Heavier, farther and hotter still cost more, but a useful spell is felt. Off when absent.
   */
  bodyCurve?: { anchor: number; exponent: number };
  /** Scales every caster's regen per turn (1 = as their Stores give). */
  regenScale?: number;
  /** Tired casting is sloppy: cost × (1 + fatigue × share of max energy already spent). */
  fatigue?: number;
  /** The player may act again and again in a turn; the n-th action costs × strain[n] (last value repeats). */
  strain?: readonly number[];
}

/** Things that happened during one step, for previews, animation and floating numbers. */
export type CastEvent =
  | { type: 'plunge'; id: string; entry: Vec2 }
  | { type: 'topple'; id: string; base: Vec2; direction: Vec2 }
  | { type: 'ignite'; id: string }
  | { type: 'hit'; id: string; energy: number; ward: number; broke: boolean }
  | { type: 'extinguish'; id: string }
  | { type: 'cloud'; id: string }
  | { type: 'drop'; id: string; at: Vec2 }
  | { type: 'flee'; id: string }
  /** A thrown thing comes down (`short`: it didn't have the speed to reach the spot). */
  | { type: 'land'; id: string; from: Vec2; to: Vec2; short: boolean }
  /** A fire's heat paid for a spell. */
  | { type: 'fuel'; id: string; amount: number; cooled: number };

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
  reason: 'knockout' | 'energyLead' | 'harmLead' | 'rescued' | 'failed';
}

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
  turnStart: { casterId: string; position: Vec2; actions?: number } | null;
  /** Solid footprints nobody can walk through (houses). */
  obstacles: Obstacle[];
  /** Harm each side has dealt (energy and ward strength taken from the other side), for the round-3 decision. */
  harm: Record<Side, number>;
  /** What happened during the last step (hits, plunges, topples). */
  events: CastEvent[];
  /** Smoke, steam and fog hanging over the arena. */
  clouds: Cloud[];
  /** What the crisis does, round by round (crisis encounters). */
  beats: import('./crisis').Beat[];
  /** Villagers to bring to safety (rescue encounters). */
  villagers: Villager[];
  /** What winning means; null for a plain duel. */
  goal: Goal | null;
  /** Wind, in metres per round: clouds drift with it and fire leans into it. */
  wind: Vec2;
  /** Hazard numbers for this encounter. */
  rules: WorldRules;
  /** The last spell each mage cast (runes joined), so the AI can avoid repeating itself. */
  lastCast: Record<string, string>;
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
  /** Caster or object the spell is aimed at (throw destination, air push target, where to hold a lift). */
  aimAt?: string;
  /** A spot on the ground the spell is aimed at (the `air` target, a gust, a lift). */
  at?: Vec2;
  /** Ward type for `block`. */
  wardType?: WardType;
  /** `fuel`: the burning thing that pays (default: the fire nearest where the spell lands). */
  sourceId?: string;
}

export type Action =
  | { type: 'setWard'; casterId: string; wardType: WardType; pool: number; gemId?: string }
  | { type: 'beginCombat' }
  | { type: 'cast'; casterId: string; runes: string[]; params: CastParams }
  | { type: 'release'; casterId: string; sustainedId: string }
  | { type: 'pass'; casterId: string }
  | { type: 'strike'; casterId: string; targetId: string }
  | { type: 'scry'; casterId: string; targetId: string; spend: number }
  | { type: 'move'; casterId: string; to: Vec2 };

export type StepResult = { ok: true; state: Encounter } | { ok: false; error: string };
