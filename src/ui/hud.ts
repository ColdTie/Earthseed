import { TUNING } from '../data/tuning';
import type { RuneRegistry } from '../data/runes';
import type { CastParams, Encounter, WardType } from '../engine/types';
import { kj } from '../engine/log';
import type { CastPreview } from '../engine/preview';
import type { GameSession } from '../game/session';
import { clear, el } from './dom';
import { SpellBuilder } from './spellBuilder';
import { SpellCircle } from './spellCircle';
import { EnergyBar, PassiveIcons, SigilBar } from './panels';
import type { SigilStore } from './sigilStore';

export type EnergyDisplay = 'both' | 'bar' | 'glow';
const DISPLAYS: EnergyDisplay[] = ['both', 'bar', 'glow'];

export interface HudHooks {
  rotate(dir: 1 | -1): void;
}

/** The player's heads-up display: spell circle, energy, passives, saved sigils, turn and feed. */
export class Hud {
  readonly root = el('div', { class: 'hud' });
  private builder: SpellBuilder;
  private wardType: WardType | null = null;
  private display: EnergyDisplay = 'both';
  private preview: CastPreview | null = null;
  private message = '';

  private readonly circle: SpellCircle;
  private readonly energy = new EnergyBar();
  private readonly passives = new PassiveIcons();
  private readonly sigils: SigilBar;
  private readonly turn = el('div', { class: 'turn' });
  private readonly feed = el('div', { class: 'feed' });
  private readonly held = el('div', { class: 'held' });
  private readonly displayBtn = el('button', { class: 'chip-btn', type: 'button' });
  private readonly waitBtn = el('button', { class: 'chip-btn', type: 'button', text: 'wait · W' });
  private readonly result = el('div', { class: 'result hidden' });

  constructor(
    private readonly session: GameSession,
    private readonly registry: RuneRegistry,
    private readonly store: SigilStore,
    private readonly hooks: HudHooks,
  ) {
    this.builder = new SpellBuilder(registry);
    this.circle = new SpellCircle(registry, {
      onRune: (id) => this.addRune(id),
      onWardType: (t) => {
        this.wardType = t;
        this.refresh();
      },
      onCast: () => this.cast(),
    });
    this.sigils = new SigilBar(this.circle.layout, {
      onLoad: (s) => this.setBuilder(this.builder.load(s.runes)),
      onSave: () => this.saveSigil(),
      onDelete: (s) => {
        this.store.remove(s.name);
        this.refresh();
      },
    });

    const energyBox = el('div', { class: 'panel energy-box' }, this.energy.root, this.passives.root, this.held);
    const top = el('div', { class: 'top-bar' }, this.turn, this.feed);
    const tools = el('div', { class: 'tools' }, this.waitBtn, this.displayBtn);
    const bottom = el('div', { class: 'bottom' },
      energyBox,
      el('div', { class: 'circle-wrap' }, this.circle.root),
      el('div', { class: 'panel sigil-box' }, this.sigils.root),
    );
    this.root.append(top, tools, bottom, this.result);

    this.displayBtn.addEventListener('click', () => this.cycleDisplay());
    this.waitBtn.addEventListener('click', () => this.wait());
    window.addEventListener('keydown', (e) => this.onKey(e));
    session.onChange(() => this.refresh());
    this.refresh();
  }

  get energyDisplay(): EnergyDisplay {
    return this.display;
  }

  /** The spell being built, for the glow preview. */
  get currentPreview(): CastPreview | null {
    return this.preview;
  }

  private params(): CastParams {
    return { power: TUNING.ui.defaultPower, ...(this.wardType ? { wardType: this.wardType } : {}) };
  }

  private setBuilder(b: SpellBuilder): void {
    this.builder = b;
    if (!b.needsWardType) this.wardType = null;
    this.message = '';
    this.refresh();
  }

  addRune(id: string): void {
    if (!this.session.isPlayersTurn) return;
    if (this.builder.runes.includes(id) && this.registry.get(id)?.type !== 'verb') return;
    this.setBuilder(this.builder.add(id));
  }

  cast(): void {
    if (!this.builder.isValid || !this.preview?.ok) return;
    const label = this.builder.label;
    const r = this.session.cast(this.builder.runes, this.params());
    if (!r.ok) {
      this.message = r.error;
      this.refresh();
      return;
    }
    this.builder = this.builder.clear();
    this.wardType = null;
    this.message = `Cast "${label}".`;
    this.refresh();
  }

  wait(): void {
    if (this.session.pass().ok) this.setBuilder(this.builder.clear());
  }

  private saveSigil(): void {
    if (!this.builder.isValid) return;
    if (!this.store.save(this.builder.label, this.builder.runes)) this.message = 'The sigil bar is full.';
    this.refresh();
  }

  private cycleDisplay(): void {
    this.display = DISPLAYS[(DISPLAYS.indexOf(this.display) + 1) % DISPLAYS.length]!;
    this.refresh();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key;
    if (k === ' ') {
      e.preventDefault();
      this.cast();
    } else if (k === 'Backspace') {
      e.preventDefault();
      this.setBuilder(this.builder.undo());
    } else if (k === 'Escape') {
      this.setBuilder(this.builder.clear());
    } else if (k === 'b' || k === 'B') {
      this.cycleDisplay();
    } else if (k === 'w' || k === 'W') {
      this.wait();
    } else if ((k === 'r' || k === 'R') && this.session.state.phase === 'over') {
      this.session.restart();
      this.setBuilder(this.builder.clear());
    } else if (k === 'q' || k === 'Q') {
      this.hooks.rotate(-1);
    } else if (k === 'e' || k === 'E') {
      this.hooks.rotate(1);
    } else if (/^[1-9]$/.test(k)) {
      const s = this.store.list()[Number(k) - 1];
      if (s) this.setBuilder(this.builder.load(s.runes));
    }
  }

  refresh(): void {
    const state = this.session.state;
    const player = this.session.player;
    const ready = this.builder.isValid && (!this.builder.needsWardType || this.wardType !== null);
    this.preview = ready && this.session.isPlayersTurn ? this.session.preview(this.builder.runes, this.params()) : null;
    const canCast = !!this.preview?.ok && this.session.isPlayersTurn;

    this.circle.update(this.builder, this.preview, this.wardType, canCast, performance.now() / 1000);
    this.energy.update(player, this.preview);
    this.passives.update(player, this.preview?.ok ? this.preview.price.total : 0);
    this.sigils.update(this.store.list(), this.builder.isValid);
    this.renderHeld(player.sustained);
    this.renderTurn(state);
    this.renderFeed(state);
    this.renderResult(state);

    this.displayBtn.textContent = `energy: ${this.display} · B`;
    this.root.dataset.display = this.display;
    this.root.classList.toggle('locked', !this.session.isPlayersTurn);
    (this.waitBtn as HTMLButtonElement).disabled = !this.session.isPlayersTurn;
  }

  private renderHeld(sustained: Encounter['casters'][number]['sustained']): void {
    clear(this.held);
    for (const s of sustained) {
      const btn = el('button', { class: 'held-chip', type: 'button', title: 'Release this spell' }, `holding "${s.label}" · −${kj(s.upkeep)}/turn · release`);
      btn.addEventListener('click', () => this.session.release(s.id));
      this.held.append(btn);
    }
  }

  private renderTurn(state: Encounter): void {
    const round = state.suddenDeath ? `Round ${state.round} · sudden death` : `Round ${state.round} of ${TUNING.rounds.count}`;
    const who = state.phase === 'over' ? 'the fight is over' : this.session.isPlayersTurn ? 'your turn' : 'waiting';
    this.turn.textContent = `${round} · ${who}`;
  }

  private renderFeed(state: Encounter): void {
    clear(this.feed);
    const lines = state.log.slice(-TUNING.ui.feedLines).map((l) => l.text);
    if (this.message && state.phase !== 'over' && !lines.includes(this.message)) lines.push(this.message);
    for (const line of lines.slice(-TUNING.ui.feedLines)) this.feed.append(el('div', { class: 'feed-line', text: line }));
  }

  private renderResult(state: Encounter): void {
    const over = state.phase === 'over' && state.result;
    this.result.classList.toggle('hidden', !over);
    if (!over) return;
    clear(this.result);
    const won = state.result!.winner === this.session.player.side;
    const how = state.result!.reason === 'energyLead' ? 'on energy after the last round' : 'by knockout';
    const again = el('button', { class: 'chip-btn', type: 'button', text: 'play again · R' });
    again.addEventListener('click', () => {
      this.session.restart();
      this.setBuilder(this.builder.clear());
    });
    this.result.append(
      el('div', { class: 'result-title', text: won ? 'Victory' : state.result!.winner ? 'Defeat' : 'Nobody stands' }),
      el('div', { class: 'result-sub', text: `Decided ${how}.` }),
      again,
    );
  }
}
