import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import { SAMPLE_ENCOUNTER, SAMPLE_SCRIPT } from '../data/casters';
import type { ScenarioDef } from '../data/scenarios';
import { TUNING } from '../data/tuning';
import { LifeLedger } from './lifeLedger';
import type { CampaignProgress } from './campaign';
import {
  aiAction, canWalk, createEncounter, strikeProblem, currentActor, prefightWards, previewCast, step,
  type Action, type CastParams, type CastPreview, type Encounter, type EncounterSetup, type WardType,
} from '../engine';

export type Listener = (state: Encounter) => void;

export interface SessionOptions {
  /** A scenario brings its own setup, goal and prefight wards. */
  scenario?: ScenarioDef;
  setup?: EncounterSetup;
  prefight?: readonly { casterId: string; wardType: WardType; pool: number }[];
  playerId?: string;
  registry?: RuneRegistry;
  /** The campaign's life debt and what the player has learned (defaults to an unsaved ledger). */
  ledger?: LifeLedger;
  /** Saved campaign progress: a win here is recorded on it. */
  campaign?: CampaignProgress;
}

/**
 * The player's side of one encounter. Wraps the pure engine: every change goes
 * through `step`. Enemy turns are driven one at a time with `stepEnemy`, so the
 * screen can show each move.
 */
export class GameSession {
  readonly playerId: string;
  readonly scenario: ScenarioDef | null;
  readonly ledger: LifeLedger;
  readonly campaign: CampaignProgress | null;
  private readonly setup: EncounterSetup;
  private readonly prefight: NonNullable<SessionOptions['prefight']>;
  private readonly registry: RuneRegistry;
  private listeners: Listener[] = [];
  state!: Encounter;

  constructor(opts: SessionOptions = {}) {
    this.scenario = opts.scenario ?? null;
    this.ledger = opts.ledger ?? new LifeLedger(null);
    this.campaign = opts.campaign ?? null;
    this.playerId = opts.playerId ?? 'player';
    const base = opts.setup ?? opts.scenario?.setup ?? SAMPLE_ENCOUNTER;
    // The player knows the secret once the mentor has taught it (or in the lesson itself); the debt carries in.
    const knows = this.ledger.learned || !!opts.scenario?.lesson;
    const breaks = this.ledger.breakLearned || !!opts.scenario?.teachesBreak;
    this.setup = {
      ...base,
      lifeDebt: (base.lifeDebt ?? 0) + this.ledger.debt,
      casters: base.casters.map((c) => (c.id === this.playerId ? { ...c, canDraw: knows && c.canDraw !== false, canBreak: breaks } : c)),
    };
    this.prefight = opts.prefight ?? opts.scenario?.prefight ?? SAMPLE_SCRIPT.prefight;
    this.registry = opts.registry ?? RUNE_REGISTRY;
    this.restart();
  }

  onChange(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private emit(): void {
    for (const l of this.listeners) l(this.state);
  }

  /** Back to the start: same seed, same wards, same initiative. */
  restart(): void {
    let s = createEncounter(this.setup);
    for (const c of s.casters) {
      if (c.profile) for (const a of prefightWards(s, c.id)) s = this.must(s, a);
      else for (const w of this.prefight.filter((x) => x.casterId === c.id)) s = this.must(s, { type: 'setWard', ...w });
    }
    s = this.must(s, { type: 'beginCombat' });
    this.state = s;
    this.emit();
  }

  get player() {
    const p = this.state.casters.find((c) => c.id === this.playerId);
    if (!p) throw new Error('No player in this encounter.');
    return p;
  }

  get isPlayersTurn(): boolean {
    return this.state.phase === 'combat' && currentActor(this.state)?.id === this.playerId;
  }

  preview(runes: readonly string[], params: CastParams): CastPreview {
    return previewCast(this.state, this.playerId, runes, params, this.registry);
  }

  cast(runes: readonly string[], params: CastParams): { ok: true } | { ok: false; error: string } {
    return this.act({ type: 'cast', casterId: this.playerId, runes: [...runes], params });
  }

  release(sustainedId: string) {
    return this.act({ type: 'release', casterId: this.playerId, sustainedId });
  }

  /** Walk somewhere within reach (does not end the turn; can be redone until you act). */
  move(to: { x: number; y: number }) {
    return this.act({ type: 'move', casterId: this.playerId, to });
  }

  /** Whether the player could walk to `to` right now, and why not. */
  canMove(to: { x: number; y: number }): { ok: true } | { ok: false; reason: string } {
    if (!this.isPlayersTurn) return { ok: false, reason: 'not your turn' };
    return canWalk(this.state, this.player, to);
  }

  /** Strike an enemy with the sword (needs to be within reach; ends the turn). */
  strike(targetId: string) {
    return this.act({ type: 'strike', casterId: this.playerId, targetId });
  }

  /** The nearest enemy within sword reach, or why there isn't one. */
  strikeTarget(): { id: string } | { error: string } {
    const me = this.player;
    const foes = this.state.casters
      .filter((c) => c.side !== me.side && !c.knockedOut)
      .sort((a, b) => Math.hypot(a.position.x - me.position.x, a.position.y - me.position.y) - Math.hypot(b.position.x - me.position.x, b.position.y - me.position.y));
    const foe = foes[0];
    const err = strikeProblem(me, foe);
    return err ? { error: err } : { id: foe!.id };
  }

  pass() {
    return this.act({ type: 'pass', casterId: this.playerId });
  }

  private act(action: Action): { ok: true } | { ok: false; error: string } {
    if (!this.isPlayersTurn) return { ok: false, error: this.state.phase === 'over' ? 'The fight is over.' : 'Not your turn.' };
    const r = step(this.state, action, this.registry);
    if (!r.ok) return r;
    this.state = r.state;
    this.recordDraws();
    if (this.scenario?.lesson && this.state.result?.reason === 'goal') this.ledger.markLearned();
    if (this.scenario?.teachesBreak && this.state.result?.winner === this.player.side) this.ledger.markBreakLearned();
    this.recordWin();
    this.emit();
    return { ok: true };
  }

  /** A won adventure goes on the campaign save. */
  private recordWin(): void {
    if (this.scenario && this.campaign && this.state.result?.winner === this.player.side) this.campaign.markWon(this.scenario.id);
  }

  /** What the player drew this step goes on the campaign's ledger (hidden, spec 6). */
  private recordDraws(): void {
    for (const e of this.state.events) {
      if (e.type === 'draw' && e.by === this.playerId) this.ledger.addDraw(e.amount);
      if (e.type === 'wither') this.ledger.addDeath(TUNING.life.debtPerDeath);
    }
  }

  /** Meet another mind at close range, staking this much energy (spec 7.4). The turn's action. */
  duel(targetId: string, commit: number) {
    return this.act({ type: 'duel', casterId: this.playerId, targetId, commit });
  }

  /** Scry another mage. Costs energy, not the turn (once per turn). */
  scry(targetId: string, spend: number) {
    return this.act({ type: 'scry', casterId: this.playerId, targetId, spend });
  }

  /** Whether an enemy is due to act. */
  get enemyToAct(): boolean {
    return this.state.phase === 'combat' && !this.isPlayersTurn;
  }

  /** One enemy action: its committed intent, or a fresh plan if that is impossible. */
  stepEnemy(): boolean {
    if (!this.enemyToAct) return false;
    const actor = currentActor(this.state)!;
    // Enemies know every rune, whatever the player has unlocked.
    const action = aiAction(this.state, RUNE_REGISTRY) ?? { type: 'pass' as const, casterId: actor.id };
    let r = step(this.state, action, RUNE_REGISTRY);
    if (!r.ok) r = step(this.state, { type: 'pass', casterId: actor.id }, RUNE_REGISTRY);
    if (!r.ok) return false;
    this.state = r.state;
    this.recordWin();
    this.emit();
    return true;
  }

  /** Let every enemy act until it is the player's turn (or the fight ends). */
  runEnemies(): void {
    for (let guard = 0; guard < 200 && this.stepEnemy(); guard++) {
      // keep going
    }
  }

  private must(s: Encounter, a: Action): Encounter {
    const r = step(s, a, this.registry);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  }
}
