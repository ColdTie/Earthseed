import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import { SAMPLE_ENCOUNTER, SAMPLE_SCRIPT } from '../data/casters';
import {
  createEncounter, currentActor, distance, parseSpell, previewCast, step,
  type Action, type CastParams, type CastPreview, type Encounter, type EncounterSetup,
} from '../engine';

export type Listener = (state: Encounter) => void;

export interface SessionOptions {
  setup?: EncounterSetup;
  prefight?: readonly { casterId: string; wardType: 'object' | 'elemental' | 'body'; pool: number }[];
  playerId?: string;
  registry?: RuneRegistry;
}

/**
 * The player's side of one encounter. Wraps the pure engine: every change goes
 * through `step`. Enemy turns pass automatically until enemy AI arrives (Milestone 6).
 */
export class GameSession {
  readonly playerId: string;
  private readonly setup: EncounterSetup;
  private readonly prefight: NonNullable<SessionOptions['prefight']>;
  private readonly registry: RuneRegistry;
  private listeners: Listener[] = [];
  state!: Encounter;

  constructor(opts: SessionOptions = {}) {
    this.setup = opts.setup ?? SAMPLE_ENCOUNTER;
    this.prefight = opts.prefight ?? SAMPLE_SCRIPT.prefight;
    this.playerId = opts.playerId ?? 'player';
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
    for (const w of this.prefight) s = this.must(s, { type: 'setWard', ...w });
    s = this.must(s, { type: 'beginCombat' });
    this.state = this.autoPass(s);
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

  /** Fill in stopgap parameters until targeting arrives (Milestone 4). */
  resolveParams(runes: readonly string[], params: CastParams): CastParams {
    const parsed = parseSpell(runes, this.registry);
    if (!parsed.ok) return params;
    const out = { ...params };
    if (!parsed.spell.target && parsed.spell.verbs.some((v) => v.noTarget === 'air') && !out.aimAt) {
      const target = this.nearestEnemy();
      if (target) out.aimAt = target;
    }
    return out;
  }

  nearestEnemy(): string | null {
    const me = this.player;
    const foes = this.state.casters
      .filter((c) => c.side !== me.side && c.knockedOut === null)
      .sort((a, b) => distance(me.position, a.position) - distance(me.position, b.position) || (a.id < b.id ? -1 : 1));
    return foes[0]?.id ?? null;
  }

  preview(runes: readonly string[], params: CastParams): CastPreview {
    return previewCast(this.state, this.playerId, runes, this.resolveParams(runes, params), this.registry);
  }

  cast(runes: readonly string[], params: CastParams): { ok: true } | { ok: false; error: string } {
    return this.act({ type: 'cast', casterId: this.playerId, runes: [...runes], params: this.resolveParams(runes, params) });
  }

  release(sustainedId: string) {
    return this.act({ type: 'release', casterId: this.playerId, sustainedId });
  }

  pass() {
    return this.act({ type: 'pass', casterId: this.playerId });
  }

  private act(action: Action): { ok: true } | { ok: false; error: string } {
    if (!this.isPlayersTurn) return { ok: false, error: this.state.phase === 'over' ? 'The fight is over.' : 'Not your turn.' };
    const r = step(this.state, action, this.registry);
    if (!r.ok) return r;
    this.state = this.autoPass(r.state);
    this.emit();
    return { ok: true };
  }

  /** Enemies wait on their turns until enemy AI exists. */
  private autoPass(s: Encounter): Encounter {
    let state = s;
    for (let guard = 0; guard < 200 && state.phase === 'combat'; guard++) {
      const a = currentActor(state);
      if (!a || a.id === this.playerId) break;
      state = this.must(state, { type: 'pass', casterId: a.id });
    }
    return state;
  }

  private must(s: Encounter, a: Action): Encounter {
    const r = step(s, a, this.registry);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  }
}
