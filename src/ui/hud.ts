import { TUNING } from '../data/tuning';
import type { RuneRegistry } from '../data/runes';
import type { CastParams, Encounter, Vec2, WardType } from '../engine/types';
import { vael } from '../engine/log';
import type { CastPreview } from '../engine/preview';
import { targetCandidates, type Candidates } from '../engine/targeting';
import { lifeSources } from '../engine/life';
import { brokenMinds } from '../engine/duel';
import { knownLayers } from '../engine/scry';
import { LifeVeil } from './lifeVeil';
import { StoryScene } from './storyScene';
import { campaignOrder } from '../data/campaign';
import { endingFor } from '../data/endings';
import type { VerbRune } from '../data/runes';
import type { GameSession } from '../game/session';
import { describeTouches } from './describe';
import { clear, el } from './dom';
import { SpellBuilder } from './spellBuilder';
import { SpellCircle } from './spellCircle';
import { EnergyBar, PassiveIcons, SigilBar } from './panels';
import type { SigilStore } from './sigilStore';
import { PowerSlider } from './powerSlider';
import { OverlapList, type OverlapItem } from './overlapList';
import { clickCandidate, clickGround, NO_TARGETING, syncTargeting, toParams, type Targeting } from './targeting';
import { stepPower } from './power';
import { Timeline } from './timeline';
import { ScryPanel } from './scryPanel';
import { GoalPanel } from './goalPanel';
import { currentActor } from '../engine/turns';
import { goalStatus } from '../engine/goals';

export type EnergyDisplay = 'both' | 'bar' | 'glow';
const DISPLAYS: EnergyDisplay[] = ['both', 'bar', 'glow'];

export interface HudHooks {
  rotate(dir: 1 | -1): void;
  /** Back to the adventure picker (optional: the plain duel page has none). */
  adventures?(): void;
}

/** The player's heads-up display: spell circle, energy, passives, saved sigils, turn and feed. */
export class Hud {
  readonly root = el('div', { class: 'hud' });
  private builder: SpellBuilder;
  private wardType: WardType | null = null;
  private display: EnergyDisplay = 'both';
  private preview: CastPreview | null = null;
  private message = '';
  private power: number = TUNING.ui.defaultPower;
  private targeting: Targeting = NO_TARGETING;
  private cands: Candidates = { targets: [], aims: [], needsAim: false, groundAim: false };
  private readonly slider = new PowerSlider((p) => {
    this.power = p;
    this.refresh();
  });
  readonly overlap = new OverlapList();
  readonly scryPanel: ScryPanel;
  private readonly timeline: Timeline;
  private readonly goalPanel: GoalPanel;
  private readonly scryBtn = el('button', { class: 'chip-btn', type: 'button', text: 'scry · S' });
  private readonly swordBtn = el('button', { class: 'chip-btn sword-btn', type: 'button', text: 'sword · F' });
  private readonly swordInfo = el('div', { class: 'sword-info' });

  private readonly circle: SpellCircle;
  private readonly energy = new EnergyBar();
  private readonly passives = new PassiveIcons();
  private readonly sigils: SigilBar;
  private readonly touchLine = el('div', { class: 'touch-line hidden' });
  private readonly turn = el('div', { class: 'turn' });
  private readonly feed = el('div', { class: 'feed' });
  private readonly held = el('div', { class: 'held' });
  private readonly payRow = el('div', { class: 'pay-row hidden' });
  private readonly veil = new LifeVeil();
  readonly story = new StoryScene();
  private epilogueShown = false;
  /** The living thing chosen to pay for the spell being built (spec 6), or the body. */
  private drawFrom: string | null = null;
  private feltState: Encounter | null = null;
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
      onUndo: () => this.setBuilder(this.builder.undo()),
      onClear: () => this.setBuilder(this.builder.clear()),
    });
    this.sigils = new SigilBar(this.circle.layout, (runes) => new SpellBuilder(registry, runes).label, {
      onLoad: (runes) => this.setBuilder(this.builder.load(runes)),
      onSave: (name) => this.saveSigil(name),
      onDelete: (s) => {
        this.store.remove(s.name);
        this.refresh();
      },
      onSignature: (s) => {
        this.store.setSignature(s.name);
        this.refresh();
      },
    });

    const energyBox = el('div', { class: 'panel energy-box' }, this.energy.root, this.passives.root, this.swordInfo, this.payRow, this.held);
    this.timeline = new Timeline(registry, session.playerId, (id) => this.scryPanel.pick(id));
    this.scryPanel = new ScryPanel(session, () => this.refresh());
    const top = el('div', { class: 'top-bar' }, this.turn, this.timeline.root, this.feed);
    this.goalPanel = new GoalPanel(session.scenario);
    const tools = el('div', { class: 'tools' }, this.goalPanel.root, el('div', { class: 'tool-row' }, this.swordBtn, this.scryBtn, this.waitBtn, this.displayBtn));
    this.swordBtn.addEventListener('click', () => this.strike());
    this.scryBtn.addEventListener('click', () => this.scryPanel.toggle());
    const bottom = el('div', { class: 'bottom' },
      energyBox,
      el('div', { class: 'circle-wrap' }, this.slider.root, this.circle.root, this.touchLine),
      el('div', { class: 'panel sigil-box' }, this.sigils.root),
    );
    this.root.append(this.veil.root, top, tools, bottom, this.result, this.overlap.root, this.scryPanel.root, this.story.root);

    this.displayBtn.addEventListener('click', () => this.cycleDisplay());
    this.waitBtn.addEventListener('click', () => this.wait());
    window.addEventListener('keydown', (e) => this.onKey(e));
    session.onChange(() => this.refresh());
    if (session.scenario?.story) this.story.show(session.scenario.story);
    this.refresh();
  }

  get energyDisplay(): EnergyDisplay {
    return this.display;
  }

  /** The spell being built, for the glow preview. */
  get currentPreview(): CastPreview | null {
    return this.preview;
  }

  /** Nothing being built: a ground click means "walk there". */
  get idle(): boolean {
    return this.session.isPlayersTurn && this.builder.isEmpty && !this.scryPanel.open && !this.overlap.open;
  }

  /** Right-click: back out one level (list, targets, spell, scry panel). */
  cancel(): void {
    if (this.overlap.open) this.overlap.hide();
    else if (this.targeting.targetIds.length > 0 || this.targeting.aimAt || this.targeting.aimPoint) this.targeting = NO_TARGETING;
    else if (!this.builder.isEmpty) this.builder = this.builder.clear();
    else if (this.scryPanel.open) this.scryPanel.toggle(false);
    this.refresh();
  }

  /** Show a short message in the feed (e.g. why you can't walk somewhere). */
  say(text: string): void {
    this.message = text;
    this.refresh();
  }

  /** Candidates, chosen targets and aim, for the scene highlight and picker. */
  get targetingView(): { active: boolean; targets: string[]; aims: string[]; chosen: string[]; aimAt: string | null; aimPoint: Vec2 | null; groundAim: boolean; sources: string[]; drawFrom: string | null } {
    const active = this.session.isPlayersTurn && !this.builder.isEmpty && (this.cands.targets.length > 0 || this.cands.aims.length > 0 || this.cands.groundAim);
    return {
      active,
      sources: this.builder.isEmpty ? [] : this.sourceIds(),
      drawFrom: this.drawFrom,
      targets: this.cands.targets.map((c) => c.id),
      aims: this.cands.aims,
      chosen: [...this.targeting.targetIds, ...(this.targeting.aimAt ? [this.targeting.aimAt] : [])],
      aimAt: this.targeting.aimAt,
      aimPoint: this.targeting.aimPoint,
      groundAim: this.session.isPlayersTurn && this.cands.groundAim,
    };
  }

  /** A click on open ground while building a spell that can be aimed: aim there. */
  aimGround(p: Vec2): boolean {
    if (!this.session.isPlayersTurn || !this.cands.groundAim) return false;
    this.targeting = clickGround(this.targeting, this.cands, p);
    this.refresh();
    return true;
  }

  private params(): CastParams {
    const base = toParams(this.targeting, this.power, this.wardType);
    return this.drawFrom ? { ...base, drawFrom: this.drawFrom } : base;
  }

  /** Living things the player could pay from right now. */
  private sources() {
    const me = this.session.player;
    return me.canDraw && this.session.isPlayersTurn ? lifeSources(this.session.state, me) : [];
  }

  /** Mages whose broken minds the player may pay from (spec 6.2). */
  private minds() {
    return this.session.isPlayersTurn ? brokenMinds(this.session.state, this.session.player) : [];
  }

  /** Everything that could pay besides the body: living things and broken minds. */
  private sourceIds(): string[] {
    return [...this.sources().map((o) => o.id), ...this.minds().map((c) => c.id)];
  }

  /** Choose what pays for the spell: null for the body, a living thing beside the player, or a broken mind. */
  payFrom(sourceId: string | null): void {
    this.drawFrom = sourceId && this.sourceIds().includes(sourceId) ? sourceId : null;
    this.refresh();
  }

  private renderPay(): void {
    const sources = this.sources();
    const minds = this.minds();
    if (this.drawFrom && !this.sourceIds().includes(this.drawFrom)) this.drawFrom = null;
    clear(this.payRow);
    const show = (sources.length > 0 || minds.length > 0) && !this.builder.isEmpty;
    this.payRow.classList.toggle('hidden', !show);
    if (!show) return;
    this.payRow.append(el('span', { class: 'pay-label', text: 'pay from' }));
    const body = el('button', { class: `pay-chip${this.drawFrom ? '' : ' on'}`, type: 'button', text: 'your body' });
    body.addEventListener('click', () => this.payFrom(null));
    this.payRow.append(body);
    for (const o of sources) {
      const chip = el('button', { class: `pay-chip life${this.drawFrom === o.id ? ' on' : ''}`, type: 'button', 'data-source': o.id, title: 'Draw its life to pay. It may not survive.', text: `the ${o.name ?? o.id} · ${vael(o.life!.energy)}` });
      chip.addEventListener('click', () => this.payFrom(this.drawFrom === o.id ? null : o.id));
      this.payRow.append(chip);
    }
    for (const c of minds) {
      const chip = el('button', { class: `pay-chip mind${this.drawFrom === c.id ? ' on' : ''}`, type: 'button', 'data-source': c.id, title: `${c.name}'s mind is broken: their energy pays. Drained to nothing, they collapse.`, text: `${c.name}'s mind · ${vael(c.energy)} · ${c.broken!.turnsLeft} turns` });
      chip.addEventListener('click', () => this.payFrom(this.drawFrom === c.id ? null : c.id));
      this.payRow.append(chip);
    }
  }

  /** The feeling of a draw (spec 6.1): long the first time, short whenever a source dies. */
  private feelDraws(state: Encounter): void {
    if (state === this.feltState) return;
    this.feltState = state;
    const mine = state.events.some((e) => e.type === 'draw' && e.by === this.session.playerId);
    if (!mine) return;
    const ledger = this.session.ledger;
    if (!ledger.firstDraw) {
      ledger.markFirstDraw();
      this.veil.play('first');
    } else if (state.events.some((e) => e.type === 'wither')) {
      this.veil.play('death');
    }
  }

  private candidatesFor(b: SpellBuilder): Candidates {
    return targetCandidates(this.session.state, this.session.playerId, b.runes, this.registry);
  }

  private setBuilder(b: SpellBuilder): void {
    const before = this.builder;
    this.builder = b;
    this.cands = this.candidatesFor(b);
    this.targeting = syncTargeting(before, b, this.targeting, this.cands);
    if (!b.needsWardType) this.wardType = null;
    this.message = '';
    this.overlap.hide();
    this.refresh();
  }

  /** A click on a scene candidate (from the picker or the overlap list). */
  pick(id: string, shift = false): void {
    if (!this.session.isPlayersTurn) return;
    const r = clickCandidate(this.builder, this.targeting, this.cands, id, shift);
    const before = this.builder;
    this.builder = r.builder;
    this.cands = this.candidatesFor(r.builder);
    this.targeting = before === r.builder ? r.targeting : { ...r.targeting, aimAt: r.targeting.aimAt && this.cands.aims.includes(r.targeting.aimAt) ? r.targeting.aimAt : null };
    this.refresh();
  }

  /** Several candidates under the cursor: let the player choose. */
  showOverlap(ids: string[], x: number, y: number, shift: boolean): void {
    const items: OverlapItem[] = ids.map((id) => this.describe(id));
    this.overlap.show(items, x, y, (id) => this.pick(id, shift));
  }

  private describe(id: string): OverlapItem {
    const c = this.session.state.casters.find((x) => x.id === id);
    if (c) return { id, label: c.name, detail: 'aim', role: 'aim' };
    const o = this.session.state.objects.find((x) => x.id === id);
    const name = this.names.get(id) ?? id;
    return { id, label: name, detail: o ? `${o.kind} · ${o.mass} kg` : '', role: 'target' };
  }

  private names = new Map<string, string>();

  /** Display names for props (from the arena data). */
  setNames(names: ReadonlyMap<string, string>): void {
    this.names = new Map(names);
  }

  addRune(id: string): void {
    if (!this.session.isPlayersTurn) return;
    if (this.builder.runes.includes(id) && this.registry.get(id)?.type !== 'verb') return;
    this.setBuilder(this.builder.add(id));
  }

  cast(): void {
    if (!this.builder.isValid || !this.preview?.ok) return;
    const label = this.builder.label;
    const saved = this.store.find(this.builder.runes);
    const params = saved && saved.name !== label ? { ...this.params(), name: saved.name } : this.params();
    const r = this.session.cast(this.builder.runes, params);
    if (!r.ok) {
      this.message = r.error;
      this.refresh();
      return;
    }
    this.store.noteCast(this.builder.runes);
    this.drawFrom = null;
    this.builder = this.builder.clear();
    this.wardType = null;
    this.targeting = NO_TARGETING;
    this.cands = this.candidatesFor(this.builder);
    this.message = `Cast "${label}".`;
    this.refresh();
  }

  /** Strike the nearest enemy in reach with the sword. */
  strike(): void {
    const t = this.session.strikeTarget();
    if ('error' in t) {
      this.message = t.error;
      this.refresh();
      return;
    }
    const r = this.session.strike(t.id);
    if (!r.ok) this.message = r.error;
    this.setBuilder(this.builder.clear());
  }

  wait(): void {
    if (this.session.pass().ok) this.setBuilder(this.builder.clear());
  }

  private saveSigil(name: string): void {
    if (!this.builder.isValid) return;
    if (!this.store.save(name, this.builder.runes)) this.message = 'The sigil bar is full.';
    else if (name.trim() && !this.store.signature) {
      // The first spell the player names becomes their signature (spec 4.8).
      this.store.setSignature(name.trim());
      this.message = `"${name.trim()}" is your signature spell.`;
    }
    this.refresh();
  }

  /** One line under the circle naming everything a vague spell will touch (spec 4.3). */
  private renderTouches(): void {
    const p = this.preview;
    const vague = this.builder.isValid && this.targeting.targetIds.length === 0 && !this.cands.needsAim;
    if (!p?.ok || !vague || p.touches.length < 2) {
      this.touchLine.textContent = '';
      this.touchLine.classList.add('hidden');
      return;
    }
    const nameOf = (id: string) => this.session.state.casters.find((c) => c.id === id)?.name ?? this.names.get(id) ?? this.session.state.objects.find((o) => o.id === id)?.name ?? id;
    this.touchLine.textContent = `touches ${describeTouches(p.touches, nameOf)}`;
    this.touchLine.classList.remove('hidden');
  }

  private cycleDisplay(): void {
    this.display = DISPLAYS[(DISPLAYS.indexOf(this.display) + 1) % DISPLAYS.length]!;
    this.refresh();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key;
    if (this.story.open) {
      if (k === ' ' || k === 'Enter') {
        e.preventDefault();
        this.story.advance();
      }
      return;
    }
    if (this.overlap.key(k)) return;
    if (k === '[' || k === ']') {
      this.power = stepPower(this.power, k === ']' ? 1 : -1);
      this.refresh();
      return;
    }
    if (k === 'Escape' && (this.targeting.targetIds.length > 0 || this.targeting.aimAt || this.targeting.aimPoint)) {
      this.targeting = NO_TARGETING;
      this.refresh();
      return;
    }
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
    } else if (k === 'f' || k === 'F') {
      this.strike();
    } else if (k === 's' || k === 'S') {
      this.scryPanel.toggle();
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
    this.cands = this.candidatesFor(this.builder);
    this.targeting = syncTargeting(this.builder, this.builder, this.targeting, this.cands);
    const ready = this.builder.isValid && (!this.builder.needsWardType || this.wardType !== null);
    this.preview = ready && this.session.isPlayersTurn ? this.session.preview(this.builder.runes, this.params()) : null;
    const canCast = !!this.preview?.ok && this.session.isPlayersTurn;

    this.circle.update(this.builder, this.preview, this.wardType, canCast, performance.now() / 1000, this.hint());
    const verb = this.builder.runes.map((id) => this.registry.get(id)).find((r): r is VerbRune => r?.type === 'verb' && r.power.unit !== 'none') ?? null;
    this.slider.update(this.session.isPlayersTurn ? verb : null, this.power, this.preview?.ok ? this.preview.payNow : null);
    this.energy.update(player, this.preview);
    this.passives.update(player, this.preview?.ok ? this.preview.price.total : 0);
    this.sigils.update(this.store.list(), this.store.recent(), this.builder.isValid);
    this.renderTouches();
    this.renderPay();
    this.feelDraws(state);
    this.renderHeld(player.sustained);
    this.renderTurn(state);
    this.timeline.update(state, this.scryPanel.selected);
    this.goalPanel.update(state);
    this.scryPanel.update(state);
    this.renderFeed(state);
    this.renderResult(state);

    this.displayBtn.textContent = `energy: ${this.display} · B`;
    this.root.dataset.display = this.display;
    this.root.classList.toggle('locked', !this.session.isPlayersTurn);
    (this.waitBtn as HTMLButtonElement).disabled = !this.session.isPlayersTurn;
    const st = this.session.strikeTarget();
    this.swordBtn.classList.toggle('ready', this.session.isPlayersTurn && 'id' in st);
    this.swordBtn.title = 'id' in st ? `Strike ${state.casters.find((c) => c.id === st.id)?.name} (${TUNING.sword.reach} m reach)` : st.error;
    (this.swordBtn as HTMLButtonElement).disabled = !this.session.isPlayersTurn;
    this.renderSword(state);
  }

  /** One short line for the circle centre: what to do next, or what the spell will cause. */
  private hint(): string | null {
    if (!this.session.isPlayersTurn || this.builder.isEmpty) return null;
    if (this.cands.needsAim && !this.targeting.aimAt && !this.targeting.aimPoint) {
      return this.cands.aims.length > 0 ? 'click a mage, a thing or the ground to aim' : 'click the ground to aim';
    }
    const p = this.preview;
    if (p?.ok) {
      const name = (id: string) => this.session.state.casters.find((c) => c.id === id)?.name ?? this.names.get(id) ?? this.session.state.objects.find((o) => o.id === id)?.name ?? id;
      if (p.draw) {
        const who = name(p.draw.id);
        const c = p.draw.deathChance;
        if (this.session.state.casters.some((m) => m.id === p.draw!.id)) {
          return c >= 0.5 ? `${who}'s mind pays · they will likely collapse!` : c >= 0.15 ? `${who}'s mind pays · they may collapse` : `${who}'s mind pays · they should stand`;
        }
        return c >= 0.5 ? `the ${who} pays · it will likely wither!` : c >= 0.15 ? `the ${who} pays · it may wither` : `the ${who} pays · it should live`;
      }
      if (p.counter) {
        const known = knownLayers(this.session.state, this.session.playerId, p.counter.id).has('wards');
        const who = name(p.counter.id);
        return !known ? `${who} holds a counter · it may unravel this` : p.counter.cancelled ? `${who}'s counter will unravel this!` : `strong enough to break ${who}'s counter`;
      }
      if (p.named.length > 0) return `spoken by name · ${name(p.named[0]!)}'s wards do not answer`;
      if (p.kept.length > 0) return `the ${name(p.kept[0]!)} is kept: it will not answer`;
      if (p.ignites.length === 1) return `the ${name(p.ignites[0]!)} catches fire`;
      if (p.ignites.length > 1) return `${p.ignites.length} things catch fire`;
      if (p.douses.length > 0) return `puts out the ${name(p.douses[0]!)}`;
      if (p.holds.length > 0) return `holds ${p.holds.length === 1 ? 'a strip' : `${p.holds.length} strips`} of the river · drains every turn`;
      const cloud = p.clouds[0];
      if (cloud) return cloud.kind === 'fog' ? 'a bank of fog' : cloud.kind === 'steam' ? 'a cloud of steam' : 'smoke';
      const dunk = p.plunges.find((id) => id !== this.session.playerId);
      if (dunk) {
        const name = this.session.state.casters.find((c) => c.id === dunk)?.name ?? dunk;
        return `${name} into the river!`;
      }
      const ko = p.knockouts.find((k) => k.id !== this.session.playerId);
      if (ko) {
        const name = this.session.state.casters.find((c) => c.id === ko.id)?.name ?? ko.id;
        return ko.reason === 'offTile' ? `${name} off the edge!` : `${name} collapses!`;
      }
    }
    if (this.builder.isValid && this.targeting.targetIds.length === 0 && this.cands.targets.length > 1 && !this.cands.needsAim) {
      return `all ${this.cands.targets.length} in range · click to choose`;
    }
    if (p?.ok && p.wind && p.moves.length === 0) return 'sets the wind';
    return null;
  }

  private renderSword(state: Encounter): void {
    const sword = state.objects.find((o) => o.wornBy === this.session.playerId && o.wards);
    const me = this.session.player;
    if (!sword || !me.sword) {
      this.swordInfo.textContent = '';
      return;
    }
    const gem = me.gems[0];
    const runes = sword.wards!.map((w) => (w.broken ? `${w.type === 'elemental' ? 'heat' : 'bind'} rune broken` : `${w.type === 'elemental' ? 'heat' : 'bind'} rune ${vael(w.pool)}`));
    this.swordInfo.textContent = `Runed sword · pommel gem ${gem ? vael(gem.energy) : 'empty'} · ${runes.join(' · ')}`;
    this.swordInfo.title = "Protection runes stop enemies from heating or moving your sword. The pommel gem pays for them, not you.";
  }

  private renderHeld(sustained: Encounter['casters'][number]['sustained']): void {
    clear(this.held);
    if (this.session.player.soakedTurns > 0) {
      this.held.append(el('div', { class: 'soaked-chip', title: 'Dunked in the river: spells waste more this turn', text: 'Soaked · spells waste more this turn' }));
    }
    for (const s of sustained) {
      const btn = el('button', { class: 'held-chip', type: 'button', title: 'Release this spell' }, `holding "${s.label}" · −${vael(s.upkeep)}/turn · release`);
      btn.addEventListener('click', () => this.session.release(s.id));
      this.held.append(btn);
    }
  }

  private renderTurn(state: Encounter): void {
    const round = `Round ${state.round} of ${state.roundLimit}`;
    const actor = currentActor(state);
    const who = state.phase === 'over' ? 'the fight is over' : this.session.isPlayersTurn ? 'your turn' : `${actor?.name ?? 'enemy'}'s turn`;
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
    const scenario = this.session.scenario;
    const won = !!over && state.result?.winner === this.session.player.side;
    // The campaign's last win ends on the forest's count (spec 6): the ending follows the epilogue.
    const last = scenario && campaignOrder().at(-1)?.id === scenario.id;
    const pages = [
      ...(scenario?.epilogue && state.result?.reason === 'goal' ? scenario.epilogue : []),
      ...(won && last ? endingFor(this.session.ledger.debt) : []),
    ];
    if (over && pages.length > 0 && !this.epilogueShown) {
      this.epilogueShown = true;
      this.story.show(pages, () => this.refresh());
    }
    if (state.phase !== 'over') this.epilogueShown = false;
    this.result.classList.toggle('hidden', !over);
    if (!over) return;
    clear(this.result);
    const reason = state.result!.reason;
    const goal = this.session.scenario?.goal.text.toLowerCase();
    const how = reason === 'knockout' ? 'Decided by knockout.'
      : reason === 'fled' ? (won ? 'The enemy has fled the field.' : 'You fled the field.')
      : reason === 'goal' ? `${goal ? `${goal}: ` : ''}done.`
      : reason === 'goalFailed' ? (state.round >= state.roundLimit && !goalStatus(state)?.failed ? `The rounds ran out before you could ${goal ?? 'reach the goal'}.` : `You can no longer ${goal ?? 'reach the goal'}.`)
      : reason === 'harmLead' ? `Decided on harm dealt after the last round (you ${vael(state.harm.player)}, them ${vael(state.harm.enemy)}).`
      : reason === 'draw' ? 'The rounds ran out with nothing decided.'
      : 'Decided on energy after the last round.';
    const again = el('button', { class: 'chip-btn', type: 'button', text: 'play again · R' });
    again.addEventListener('click', () => {
      this.session.restart();
      this.setBuilder(this.builder.clear());
    });
    const actions = el('div', { class: 'result-actions' }, again);
    if (this.hooks.adventures) {
      const pick = el('button', { class: 'chip-btn', type: 'button', text: 'adventures' });
      pick.addEventListener('click', () => this.hooks.adventures?.());
      actions.append(pick);
    }
    this.result.append(
      el('div', { class: 'result-title', text: won ? 'Victory' : state.result!.winner ? 'Defeat' : reason === 'draw' ? 'Stalemate' : 'Nobody stands' }),
      el('div', { class: 'result-sub', text: how }),
      actions,
    );
  }
}
