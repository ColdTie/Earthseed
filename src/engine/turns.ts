import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import type { Action, ArenaHazards, Caster, Encounter, Gem, GoalDef, Obstacle, RiverInfo, Side, Stats, StepResult, Tile, Vec2, Villager, WardType, WorldObject } from './types';
import { applyRegen, maxEnergyFor, spend } from './energy';
import { tickRebound, updateRebound } from './passives';
import { roll, seedRng } from './rng';
import { applyLifeDebt } from './life';
import { duelProblem, mindDuel, tickBreaks } from './duel';
import { planFeint } from './ai';
import { castSpell, releaseSustained, strike } from './spells';
import { wardBudget, wardSetupCost } from './wards';
import { checkKnockouts, dropEverything, encounterResult, energyShare } from './knockout';
import { article, vael, log, newId } from './log';
import { beginEvents, endOfRoundBurn, startOfTurnHazards, syncWorn, takeEvents } from './hazards';
import { driftClouds, smokeFromFires, spreadFires } from './world';
import { canScry, forgetIntent, scry } from './scry';
import { canWalk, moveReach, reachableSamples } from './movement';
import { goalResult, stepVillagers } from './goals';
import { distance } from './physics';
import { intentStillValid, planMove, planPosition } from './ai';
import { galeAtTurnStart, setUpArena } from './arena';

/** Registry used for AI planning inside a step (set per step call). */
const REGISTRY = new WeakMap<Encounter, RuneRegistry>();
function registryFor(state: Encounter): RuneRegistry {
  return REGISTRY.get(state) ?? RUNE_REGISTRY;
}

/** Every standing AI mage commits to one move for the round. */
export function planIntents(state: Encounter, registry: RuneRegistry = RUNE_REGISTRY): void {
  state.intents = {};
  for (const c of state.casters) {
    if (!c.profile || c.knockedOut) continue;
    const { action, rng } = planMove(state, c.id, registry);
    state.rng = rng;
    const feint = c.feints ? planFeint(state, c.id, action, registry) : null;
    state.intents[c.id] = { action, round: state.round, ...(feint ? { feint } : {}) };
  }
}

/** The move the current AI mage makes now: its intent, or a fresh plan if that is no longer possible. */
export function aiAction(state: Encounter, registry: RuneRegistry = RUNE_REGISTRY): Action | null {
  const actor = currentActor(state);
  if (!actor || !actor.profile) return null;
  // First, maybe walk somewhere better (only once: after moving, it acts).
  const start = state.turnStart?.casterId === actor.id ? state.turnStart.position : actor.position;
  const moved = start.x !== actor.position.x || start.y !== actor.position.y;
  if (!moved) {
    const spot = planPosition(state, actor.id, registry);
    if (spot) return { type: 'move', casterId: actor.id, to: spot };
  }
  const intent = state.intents[actor.id];
  if (intent && intent.round === state.round && intentStillValid(state, intent.action, registry)) return intent.action;
  return planMove({ ...structuredClone(state), log: [] }, actor.id, registry).action;
}

export interface CasterSetup {
  id: string;
  name: string;
  side: Side;
  stats: Stats;
  position: Vec2;
  waste?: number;
  gems?: Gem[];
  profile?: string;
  sword?: boolean;
  canDraw?: boolean;
  /** Has learned to break minds (spec 6.2). */
  canBreak?: boolean;
  /** Extra Guard as a share of the base (spec 8.2 mind shields). */
  mindShield?: number;
  /** Shows a decoy intent until a won duel reveals the truth (spec 8.2 feints). */
  feints?: boolean;
  /** The true name (spec 6.3). */
  trueName?: string;
}

export interface EncounterSetup {
  seed: number;
  lethal?: boolean;
  tile: Tile;
  casters: CasterSetup[];
  objects: Omit<WorldObject, 'height' | 'speed' | 'heldBy'>[];
  river?: RiverInfo | null;
  obstacles?: Obstacle[];
  villagers?: Omit<Villager, 'state'>[];
  goal?: GoalDef;
  /** Rounds before the goal fails (or harm decides, without a goal). */
  rounds?: number;
  /** Life debt carried in from earlier encounters (spec 6). */
  lifeDebt?: number;
  /** Hazard arena conditions (spec 8.2): standing mist, a gale, dead ground. */
  arena?: ArenaHazards;
}

export function createCaster(setup: CasterSetup): Caster {
  const max = maxEnergyFor(setup.stats);
  return {
    id: setup.id,
    name: setup.name,
    side: setup.side,
    stats: { ...setup.stats },
    energy: max,
    maxEnergy: max,
    waste: setup.waste ?? TUNING.waste.base,
    position: { ...setup.position },
    wards: [],
    gems: (setup.gems ?? []).map((g) => ({ ...g })),
    rebound: { wasDrained: false, activeTurns: 0, cooldownTurns: 0 },
    sustained: [],
    installments: [],
    knockedOut: null,
    soakedTurns: 0,
    ...(setup.profile ? { profile: setup.profile } : {}),
    ...(setup.sword ? { sword: true } : {}),
    ...(setup.canDraw ? { canDraw: true } : {}),
    ...(setup.canBreak ? { canBreak: true } : {}),
    ...(setup.mindShield ? { mindShield: setup.mindShield } : {}),
    ...(setup.feints ? { feints: true } : {}),
    ...(setup.trueName ? { trueName: setup.trueName } : {}),
  };
}

/** A new encounter in the prefight phase. */
export function createEncounter(setup: EncounterSetup): Encounter {
  const state: Encounter = {
    seed: setup.seed,
    rng: seedRng(setup.seed),
    phase: 'prefight',
    lethal: setup.lethal ?? false,
    tile: { ...setup.tile },
    casters: setup.casters.map(createCaster),
    objects: setup.objects.map((o) => ({ ...o, position: { ...o.position }, ...(o.life ? { life: { ...o.life } } : {}), height: 0, speed: 0, heldBy: null })),
    river: setup.river ? structuredClone(setup.river) : null,
    order: [],
    initiative: {},
    turnIndex: 0,
    round: 0,
    suddenDeath: false,
    wardBudgetSpent: {},
    result: null,
    log: [],
    nextId: 0,
    intents: {},
    knowledge: {},
    scried: null,
    turnStart: null,
    harm: { player: 0, enemy: 0 },
    events: [],
    clouds: [],
    wind: null,
    arena: setup.arena ? structuredClone(setup.arena) : null,
    villagers: (setup.villagers ?? []).map((v) => ({ ...v, position: { ...v.position }, state: 'waiting' as const })),
    goal: setup.goal ? structuredClone(setup.goal) : null,
    roundLimit: setup.rounds ?? TUNING.rounds.count,
    lastActions: {},
    lifeDebt: setup.lifeDebt ?? 0,
    livesTaken: 0,
    drawsSeen: {},
    drawnFrom: [],
    obstacles: (setup.obstacles ?? []).map((o) => ({ ...o, center: { ...o.center } })),
  };
  syncWorn(state);
  applyLifeDebt(state);
  setUpArena(state);
  return state;
}

export function currentActor(state: Encounter): Caster | null {
  if (state.phase !== 'combat') return null;
  const id = state.order[state.turnIndex];
  return state.casters.find((c) => c.id === id) ?? null;
}

/**
 * Apply one action. Pure: the input state is never changed.
 * In combat each caster gets exactly one action per turn, then play moves on.
 */
export function step(input: Encounter, action: Action, registry: RuneRegistry = RUNE_REGISTRY): StepResult {
  if (input.phase === 'over') return { ok: false, error: 'The encounter is over.' };
  const state = structuredClone(input);
  REGISTRY.set(state, registry);
  state.events = [];
  beginEvents(state);
  const res = stepInner(input, state, action, registry);
  if (res.ok) res.state.events = takeEvents(state);
  else takeEvents(state);
  return res;
}

function stepInner(input: Encounter, state: Encounter, action: Action, registry: RuneRegistry): StepResult {

  switch (action.type) {
    case 'setWard': {
      if (state.phase !== 'prefight') return { ok: false, error: 'Wards are set before round 1.' };
      const caster = state.casters.find((c) => c.id === action.casterId);
      if (!caster) return { ok: false, error: `Unknown caster ${action.casterId}.` };
      const err = setWard(state, caster, action.wardType, action.pool, action.gemId);
      return err ? { ok: false, error: err } : { ok: true, state };
    }
    case 'beginCombat':
      if (state.phase !== 'prefight') return { ok: false, error: 'Combat has already begun.' };
      beginCombat(state);
      return { ok: true, state };
    case 'move': {
      if (state.phase !== 'combat') return { ok: false, error: 'Combat has not begun.' };
      const actor = currentActor(state);
      if (!actor || actor.id !== action.casterId) return { ok: false, error: `It is not ${action.casterId}'s turn.` };
      const check = canWalk(state, actor, action.to);
      if (!check.ok) return { ok: false, error: `Can't move there: ${check.reason}.` };
      const d = Math.hypot(action.to.x - actor.position.x, action.to.y - actor.position.y);
      actor.position = { ...action.to };
      syncWorn(state);
      log(state, actor.id, `${actor.name} moves ${d.toFixed(1)} m.`);
      // Walking does not end the turn.
      return { ok: true, state };
    }
    case 'scry': {
      if (state.phase !== 'combat') return { ok: false, error: 'Combat has not begun.' };
      const actor = currentActor(state);
      if (!actor || actor.id !== action.casterId) return { ok: false, error: `It is not ${action.casterId}'s turn.` };
      const err = canScry(state, actor.id, action.targetId);
      if (err) return { ok: false, error: err };
      if (!(action.spend > 0)) return { ok: false, error: 'Scrying needs some energy.' };
      scry(state, actor, action.targetId, action.spend);
      // Scrying does not end the turn, but it can still exhaust the scryer.
      settle(state);
      return { ok: true, state };
    }
    case 'counter': {
      if (state.phase !== 'combat') return { ok: false, error: 'Combat has not begun.' };
      const actor = currentActor(state);
      if (!actor || actor.id !== action.casterId) return { ok: false, error: `It is not ${action.casterId}'s turn.` };
      if (!(action.pool > 0)) return { ok: false, error: 'A counter needs something to spend.' };
      actor.counter = { pool: action.pool };
      log(state, actor.id, `${actor.name} waits, hands open, holding a counter.`);
      state.lastActions[actor.id] = action;
      forgetIntent(state, actor.id);
      settle(state);
      if (state.phase === 'combat') advance(state);
      return { ok: true, state };
    }
    case 'duel': {
      if (state.phase !== 'combat') return { ok: false, error: 'Combat has not begun.' };
      const actor = currentActor(state);
      if (!actor || actor.id !== action.casterId) return { ok: false, error: `It is not ${action.casterId}'s turn.` };
      const err = duelProblem(state, actor, action.targetId);
      if (err) return { ok: false, error: err };
      if (!(action.commit > 0)) return { ok: false, error: 'A duel needs a stake.' };
      const target = state.casters.find((c) => c.id === action.targetId)!;
      mindDuel(state, actor, target, action.commit);
      state.lastActions[actor.id] = action;
      forgetIntent(state, actor.id);
      settle(state);
      if (state.phase === 'combat') advance(state);
      return { ok: true, state };
    }
    case 'flee': {
      if (state.phase !== 'combat') return { ok: false, error: 'Combat has not begun.' };
      const actor = currentActor(state);
      if (!actor || actor.id !== action.casterId) return { ok: false, error: `It is not ${action.casterId}'s turn.` };
      flee(state, actor);
      state.lastActions[actor.id] = action;
      forgetIntent(state, actor.id);
      settle(state);
      if (state.phase === 'combat') advance(state);
      return { ok: true, state };
    }
    case 'cast':
    case 'release':
    case 'strike':
    case 'pass': {
      if (state.phase !== 'combat') return { ok: false, error: 'Combat has not begun.' };
      const actor = currentActor(state);
      if (!actor || actor.id !== action.casterId) return { ok: false, error: `It is not ${action.casterId}'s turn.` };
      if (action.type === 'cast') {
        const res = castSpell(state, actor, action.runes, action.params, registry);
        if (!res.ok) return { ok: false, error: res.error };
      } else if (action.type === 'strike') {
        const target = state.casters.find((c) => c.id === action.targetId);
        const err = strikeProblem(actor, target);
        if (err) return { ok: false, error: err };
        strike(state, actor, target!);
      } else if (action.type === 'release') {
        if (!releaseSustained(state, actor, action.sustainedId)) return { ok: false, error: 'Nothing to release.' };
      } else {
        log(state, actor.id, `${actor.name} waits.`);
      }
      state.lastActions[actor.id] = action;
      forgetIntent(state, actor.id);
      // Soaked lasts for the turn after the dunking, then dries off.
      const me = state.casters.find((c) => c.id === actor.id);
      if (me && me.soakedTurns > 0 && !soakedThisTurn(input, me.id)) me.soakedTurns -= 1;
      settle(state);
      if (state.phase === 'combat') advance(state);
      return { ok: true, state };
    }
  }
}

function setWard(state: Encounter, caster: Caster, type: WardType, pool: number, gemId?: string): string | null {
  if (pool <= 0) return 'A ward needs a positive pool.';
  if (gemId && !caster.gems.some((g) => g.id === gemId)) return `Unknown gem ${gemId}.`;
  const cost = wardSetupCost(pool);
  const spent = state.wardBudgetSpent[caster.id] ?? 0;
  if (spent + cost > wardBudget(caster) + 1e-9) return 'Not enough ward budget.';
  state.wardBudgetSpent[caster.id] = spent + cost;
  spend(caster, cost);
  caster.wards.push({
    id: newId(state, 'ward'),
    type,
    pool,
    source: gemId ? { kind: 'gem', gemId } : { kind: 'caster' },
    broken: false,
  });
  log(state, caster.id, `${caster.name} sets ${article(type)} ${type} ward (${vael(pool)}).`);
  return null;
}

/** Initiative: d20 + Fitness. Ties go to higher Mind, then id. */
function beginCombat(state: Encounter): void {
  for (const c of state.casters) {
    const [r, rng] = roll(state.rng, TUNING.rounds.initiativeDie);
    state.rng = rng;
    state.initiative[c.id] = r + c.stats.fitness;
  }
  state.order = [...state.casters]
    .sort((a, b) => {
      const d = (state.initiative[b.id] ?? 0) - (state.initiative[a.id] ?? 0);
      if (d !== 0) return d;
      if (b.stats.mind !== a.stats.mind) return b.stats.mind - a.stats.mind;
      return a.id < b.id ? -1 : 1;
    })
    .map((c) => c.id);
  state.phase = 'combat';
  state.round = 1;
  state.turnIndex = 0;
  log(state, null, `Round 1. Order: ${state.order.map((id) => state.casters.find((c) => c.id === id)?.name ?? id).join(', ')}.`);
  planIntents(state, registryFor(state));
  startTurnOrSkip(state);
}

/** After any change: knockouts, Rebound transitions, and the end of the fight. */
function settle(state: Encounter): void {
  checkKnockouts(state);
  for (const c of state.casters) {
    if (!c.knockedOut && updateRebound(c)) log(state, c.id, `${c.name} rebounds: less waste for a while.`);
  }
  const result = encounterResult(state) ?? goalResult(state, false);
  if (result) finish(state, result);
}

/** Run for the nearest edge; leave the field on reaching it. */
function flee(state: Encounter, c: Caster): void {
  const hw = state.tile.width / 2;
  const hd = state.tile.depth / 2;
  const edges: Vec2[] = [
    { x: Math.sign(c.position.x || 1) * hw, y: c.position.y },
    { x: c.position.x, y: Math.sign(c.position.y || 1) * hd },
  ];
  const edge = edges.sort((a, b) => distance(a, c.position) - distance(b, c.position))[0]!;
  const start = state.turnStart?.casterId === c.id ? state.turnStart.position : c.position;
  if (distance(edge, start) <= moveReach(c) + 0.5) {
    c.knockedOut = 'fled';
    dropEverything(state, c);
    log(state, c.id, `${c.name} flees the field!`);
    return;
  }
  const spots = reachableSamples(state, c).sort((a, b) => distance(a, edge) - distance(b, edge));
  const to = spots[0];
  if (to && distance(to, edge) < distance(c.position, edge)) {
    c.position = { ...to };
    syncWorn(state);
  }
  log(state, c.id, `${c.name} runs for the edge.`);
}

function finish(state: Encounter, result: NonNullable<Encounter['result']>): void {
  state.result = result;
  state.phase = 'over';
  const how: Record<typeof result.reason, string> = {
    knockout: 'by knockout', fled: 'as the other side flees', harmLead: 'on harm dealt', energyLead: 'on energy',
    goal: 'the goal is met', goalFailed: 'the goal has failed', draw: '',
  };
  if (!result.winner) log(state, null, result.reason === 'draw' ? 'The rounds run out with nothing decided.' : 'Nobody is left standing.');
  else if (result.reason === 'goal' || result.reason === 'goalFailed') log(state, null, `The fight ends: ${how[result.reason]}.`);
  else log(state, null, `The ${result.winner} side wins ${how[result.reason]}.`);
}

/** Move to the next standing caster, closing rounds as needed. */
function advance(state: Encounter): void {
  state.turnIndex += 1;
  startTurnOrSkip(state);
}

function startTurnOrSkip(state: Encounter): void {
  // Bounded loop: each pass either starts a turn or moves the index.
  for (let guard = 0; guard < 1000 && state.phase === 'combat'; guard++) {
    if (state.turnIndex >= state.order.length) {
      endOfRoundBurn(state);
      spreadFires(state);
      smokeFromFires(state);
      driftClouds(state);
      stepVillagers(state);
      settle(state);
      if (state.phase !== 'combat') return;
      endRound(state);
      if (state.phase !== 'combat') return;
      state.round += 1;
      state.turnIndex = 0;
      planIntents(state, registryFor(state));
      log(state, null, `Round ${state.round}.`);
    }
    const actor = currentActor(state);
    if (actor && !actor.knockedOut) {
      beginTurn(state, actor);
      if (state.phase !== 'combat') return;
      if (!actor.knockedOut) return; // their turn now
    }
    state.turnIndex += 1;
  }
}

/** Start-of-turn upkeep: Rebound timers, regen, held spells, `slowly` payments. */
function beginTurn(state: Encounter, c: Caster): void {
  state.turnStart = { casterId: c.id, position: { ...c.position } };
  tickRebound(c);
  tickBreaks(state, c.id);
  if (c.counter) {
    delete c.counter;
    log(state, c.id, `${c.name} lets the counter go.`);
  }
  applyRegen(c);
  for (const s of c.sustained) {
    spend(c, s.upkeep);
    log(state, c.id, `${c.name} holds "${s.label}" (${vael(s.upkeep)}).`);
  }
  for (const p of c.installments) {
    spend(c, p.perTurn);
    p.turnsLeft -= 1;
  }
  c.installments = c.installments.filter((p) => p.turnsLeft > 0);
  startOfTurnHazards(state, c);
  galeAtTurnStart(state, c);
  settle(state);
}

/** True if this caster was already Soaked before the action (so the action spends it). */
function soakedThisTurn(before: Encounter, id: string): boolean {
  return (before.casters.find((c) => c.id === id)?.soakedTurns ?? 0) === 0;
}

/**
 * After each round: a goal met or failed ends the fight. After the last round with no
 * goal, whoever dealt clearly more harm wins; otherwise nothing is decided. No sudden death.
 */
function endRound(state: Encounter): void {
  const byGoal = goalResult(state, true);
  if (byGoal) {
    finish(state, byGoal);
    return;
  }
  if (state.goal || state.round < state.roundLimit) return;
  // Whoever did more harm (energy and ward strength taken from the other side) wins.
  const p = state.harm.player;
  const e = state.harm.enemy;
  const margin = Math.max(TUNING.rounds.harmMarginMin, TUNING.rounds.harmMarginShare * Math.max(p, e));
  log(state, null, `Harm dealt: you ${vael(p)}, them ${vael(e)}.`);
  if (Math.abs(p - e) >= margin) finish(state, { winner: p > e ? 'player' : 'enemy', reason: 'harmLead' });
  else finish(state, { winner: null, reason: 'draw' });
}

/** Why this mage can't strike that one with a sword right now (null if it can). */
export function strikeProblem(actor: Caster, target: Caster | undefined): string | null {
  if (!actor.sword) return 'No sword.';
  if (!target || target.knockedOut) return 'Nobody to strike.';
  if (target.side === actor.side) return "You won't strike an ally.";
  const d = Math.hypot(target.position.x - actor.position.x, target.position.y - actor.position.y);
  if (d > TUNING.sword.reach) return `Too far to strike (${d.toFixed(1)} m; get within ${TUNING.sword.reach} m).`;
  return null;
}
