import { TUNING } from '../data/tuning';
import type { RuneRegistry } from '../data/runes';
import type { CastParams, Encounter, WardType } from '../engine/types';
import { vael } from '../engine/log';
import type { CastPreview } from '../engine/preview';
import { actionsOn, targetCandidates, type Candidates, type ThingAction } from '../engine/targeting';
import type { VerbRune } from '../data/runes';
import type { GameSession } from '../game/session';
import { clear, el } from './dom';
import { SpellBuilder } from './spellBuilder';
import { SpellCircle } from './spellCircle';
import { EnergyBar, PassiveIcons, SigilBar } from './panels';
import type { SigilStore } from './sigilStore';
import { PowerSlider } from './powerSlider';
import { OverlapList, type OverlapItem } from './overlapList';
import { chooseSpot, clickCandidate, NO_TARGETING, syncTargeting, toParams, type Targeting } from './targeting';
import { ScenarioPanel } from './scenarioPanel';
import { stepPower } from './power';
import { Timeline } from './timeline';
import { ScryPanel } from './scryPanel';
import { currentActor } from '../engine/turns';
import { actionsThisTurn, bodyFactors } from '../engine/cost';
import { crisisScore } from '../engine/crisis';
import type { Vec2 } from '../engine/types';
import { CastGuide } from './castGuide';
import { castSteps, type Steps } from './castSteps';
import { describeOutcome } from './outcome';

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
  private power: number = TUNING.ui.defaultPower;
  private targeting: Targeting = NO_TARGETING;
  private cands: Candidates = { targets: [], aims: [], needsAim: false, wantsSpot: false };
  private readonly slider = new PowerSlider((p) => {
    this.power = p;
    this.refresh();
  });
  readonly overlap = new OverlapList();
  readonly scryPanel: ScryPanel;
  private readonly timeline: Timeline;
  private readonly scryBtn = el('button', { class: 'chip-btn', type: 'button', text: 'scry · S' });
  private readonly swordBtn = el('button', { class: 'chip-btn sword-btn', type: 'button', text: 'sword · F' });
  private readonly swordInfo = el('div', { class: 'sword-info' });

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
  private readonly scenario = new ScenarioPanel();
  /** A spell that would kill you needs a second Space (the game warns; it won't stop you). */
  private armed: string | null = null;
  private steps: Steps | null = null;
  private readonly guide: CastGuide;
  /** What's under the mouse: a candidate, and the ground point. */
  private hoverId: string | null = null;
  private hoverSpot: Vec2 | null = null;
  /** The preview for aiming at what's under the mouse, while a destination is still to choose. */
  private hoverPreview: CastPreview | null = null;
  private hoverKey = '';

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
    this.sigils = new SigilBar(this.circle.layout, {
      onLoad: (s) => this.setBuilder(this.builder.load(s.runes)),
      onSave: () => this.saveSigil(),
      onDelete: (s) => {
        this.store.remove(s.name);
        this.refresh();
      },
    });

    const energyBox = el('div', { class: 'panel energy-box' }, this.energy.root, this.passives.root, this.swordInfo, this.held);
    this.timeline = new Timeline(registry, session.playerId, (id) => this.scryPanel.pick(id));
    this.scryPanel = new ScryPanel(session, () => this.refresh());
    const top = el('div', { class: 'top-bar' }, this.turn, this.timeline.root, this.feed);
    const tools = el('div', { class: 'tools' }, this.swordBtn, this.scryBtn, this.waitBtn, this.displayBtn);
    this.swordBtn.addEventListener('click', () => this.strike());
    this.scryBtn.addEventListener('click', () => this.scryPanel.toggle());
    this.guide = new CastGuide(this.slider.root, () => this.cast());
    const bottom = el('div', { class: 'bottom' },
      energyBox,
      el('div', { class: 'circle-wrap' }, this.circle.root),
      el('div', { class: 'right-col' }, this.guide.root, el('div', { class: 'panel sigil-box' }, this.sigils.root)),
    );
    this.root.append(top, tools, bottom, this.scenario.root, this.result, this.overlap.root, this.scryPanel.root);

    this.displayBtn.addEventListener('click', () => this.cycleDisplay());
    this.waitBtn.addEventListener('click', () => this.wait());
    window.addEventListener('keydown', (e) => this.onKey(e));
    session.onChange(() => this.refresh());
    this.refresh();
  }

  get energyDisplay(): EnergyDisplay {
    return this.display;
  }

  /** The spell being built, for the glow and the ghost: aimed at the mouse while you choose where. */
  get currentPreview(): CastPreview | null {
    return this.hoverPreview ?? this.preview;
  }

  /** Waiting for a destination: the mouse position previews it. */
  private get choosingWhere(): boolean {
    const st = this.steps;
    if (!this.session.isPlayersTurn || !st) return false;
    // A lift may still be aimed once it is ready: preview where it would hang.
    const holdOpen = st.where === 'hold' && st.current === 'ready' && st.steps.some((x) => x.key === 'where' && !x.done);
    return st.current === 'where' || (st.current === 'what' && st.where === 'air') || holdOpen;
  }

  /**
   * The mouse moved over the board: remember what's under it, and while a
   * destination is still to choose, preview the spell aimed there.
   */
  hover(id: string | null, spot: Vec2 | null): void {
    this.hoverId = id;
    this.hoverSpot = spot;
    let next: CastPreview | null = null;
    let key = '';
    if (this.choosingWhere && this.builder.isValid) {
      const aim = id && this.cands.aims.includes(id) ? id : null;
      // Over a thing the spell could act on, the click picks it: don't preview a gust there.
      const thing = !aim && this.steps?.current === 'what' && !!id && this.cands.targets.some((c) => c.id === id);
      if (!thing && (aim || (spot && this.cands.wantsSpot))) {
        key = aim ? `aim:${aim}` : `at:${spot!.x.toFixed(1)},${spot!.y.toFixed(1)}`;
        if (key === this.hoverKey) return;
        const t = aim ? { ...this.targeting, aimAt: aim, at: null } : { ...this.targeting, aimAt: null, at: { ...spot! } };
        next = this.session.preview(this.builder.runes, toParams(t, this.power, this.wardType));
      }
    }
    if (key === this.hoverKey && !next) return;
    this.hoverKey = key;
    this.hoverPreview = next;
    this.renderGuide();
  }

  /** A short label for the tooltip at the mouse. */
  get hoverText(): string | null {
    if (!this.session.isPlayersTurn || !this.steps || this.builder.isEmpty) return null;
    const name = (id: string) => this.nameOf(id);
    if (this.steps.current === 'what' && this.hoverId && this.cands.targets.some((c) => c.id === this.hoverId)) {
      return `${name(this.hoverId)} · click to ${this.steps.verb ?? 'pick'} it`;
    }
    if (this.choosingWhere) {
      if (this.hoverPreview?.ok) {
        const lines = describeOutcome(this.hoverPreview, this.session.state, this.session.playerId);
        const first = lines.find((l) => l.tone === 'good' && !l.text.startsWith('The burning')) ?? lines.find((l) => !l.text.startsWith('Costs')) ?? lines[0];
        return first ? `${first.text} · click` : 'click to aim here';
      }
      if (this.hoverPreview && !this.hoverPreview.ok) return this.hoverPreview.error;
      return null;
    }
    if (this.steps.current === 'what' && this.hoverId && this.cands.targets.some((c) => c.id === this.hoverId)) {
      return `${name(this.hoverId)} · click to ${this.steps.verb ?? 'pick'} it`;
    }
    return null;
  }

  private nameOf(id: string): string {
    const c = this.session.state.casters.find((x) => x.id === id);
    if (c) return c.name;
    return this.names.get(id) ?? this.session.state.objects.find((o) => o.id === id)?.name ?? id;
  }

  /** Nothing being built: a ground click means "walk there". */
  get idle(): boolean {
    return this.session.isPlayersTurn && this.builder.isEmpty && !this.scryPanel.open && !this.overlap.open;
  }

  /** Right-click: back out one level (list, targets, spell, scry panel). */
  cancel(): void {
    if (this.overlap.open) this.overlap.hide();
    else if (this.targeting.aimAt || this.targeting.at) this.targeting = { ...this.targeting, aimAt: null, at: null };
    else if (this.targeting.targetIds.length > 0) this.targeting = NO_TARGETING;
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
  get targetingView(): { active: boolean; targets: string[]; aims: string[]; chosen: string[]; aimAt: string | null; at: { x: number; y: number } | null; wantsSpot: boolean; hover: string | null; sources: string[] } {
    const active = this.session.isPlayersTurn && !this.builder.isEmpty && (this.cands.targets.length > 0 || this.cands.aims.length > 0 || this.cands.wantsSpot);
    // Choosing where: only the chosen thing stays lit, so a click lands on the ground or a mage.
    const focus = this.steps?.current === 'where';
    const fuel = this.currentPreview?.ok ? this.currentPreview.fuel : null;
    return {
      active,
      hover: this.hoverId,
      sources: fuel ? [fuel.id] : [],
      targets: focus ? this.targeting.targetIds.filter((id) => this.cands.targets.some((c) => c.id === id)) : this.cands.targets.map((c) => c.id),
      aims: this.cands.aims,
      chosen: [...this.targeting.targetIds, ...(this.targeting.aimAt ? [this.targeting.aimAt] : [])],
      aimAt: this.targeting.aimAt,
      at: this.targeting.at ?? null,
      wantsSpot: this.session.isPlayersTurn && this.cands.wantsSpot,
    };
  }

  /** A ground click while the spell wants a spot (air, a gust, where to hold a lift). */
  pickSpot(p: { x: number; y: number }): void {
    if (!this.session.isPlayersTurn) return;
    this.targeting = chooseSpot(this.targeting, this.cands, p);
    this.armed = null;
    this.clearHover();
    this.refresh();
  }

  private clearHover(): void {
    this.hoverPreview = null;
    this.hoverKey = '';
  }

  private params(): CastParams {
    return toParams(this.targeting, this.power, this.wardType);
  }

  /**
   * Object first: a click on a thing (with no spell being built) lists what you can
   * do to it. Returns false when there is nothing, so the click can walk instead.
   */
  openThing(id: string, x: number, y: number): boolean {
    if (!this.session.isPlayersTurn || !this.builder.isEmpty) return false;
    const acts = actionsOn(this.session.state, this.session.playerId, id, this.registry);
    if (acts.length === 0) return false;
    const items: OverlapItem[] = acts.map((a, k) => ({ id: String(k), label: a.label, detail: a.release ? 'free' : a.runes.join(' '), role: 'verb' }));
    this.overlap.show(items, x, y, (k) => this.startFrom(acts[Number(k)]!), `${this.nameOf(id)}: what to do?`);
    return true;
  }

  /** Start a spell from a thing's action: its runes chosen and the thing picked. */
  private startFrom(a: ThingAction): void {
    if (a.release) {
      const r = this.session.release(a.release);
      if (!r.ok) this.message = r.error;
      this.refresh();
      return;
    }
    let b = this.builder.clear();
    for (const r of a.runes) b = b.add(r);
    this.setBuilder(b);
    this.targeting = { ...NO_TARGETING, targetIds: a.targetId ? [a.targetId] : [], aimAt: a.aimAt ?? null };
    this.refresh();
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
    this.armed = null;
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
    this.clearHover();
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
    if (this.steps && this.steps.current !== 'ready') {
      this.message = this.steps.prompt;
      this.refresh();
      return;
    }
    const label = this.builder.label;
    // "A spell does exactly what it says." Warn once before it kills you; then let it.
    const key = JSON.stringify([this.builder.runes, this.params()]);
    if (this.preview.collapses && this.armed !== key) {
      this.armed = key;
      this.message = `This will take ${vael(this.preview.payNow)} and you have ${vael(this.preview.energyBefore)}: you will collapse. Press Space again to cast anyway.`;
      this.refresh();
      return;
    }
    this.armed = null;
    const r = this.session.cast(this.builder.runes, this.params());
    if (!r.ok) {
      this.message = r.error;
      this.refresh();
      return;
    }
    this.builder = this.builder.clear();
    this.wardType = null;
    this.targeting = NO_TARGETING;
    this.cands = this.candidatesFor(this.builder);
    const again = this.session.isPlayersTurn && this.session.state.rules.strain;
    this.message = again
      ? `Cast "${label}". Cast again (next costs ×${bodyFactors(this.session.state, this.session.player).strain}) or press W to end your turn.`
      : `Cast "${label}".`;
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
    if (this.overlap.key(k)) return;
    if (k === '[' || k === ']') {
      this.power = stepPower(this.power, k === ']' ? 1 : -1);
      this.refresh();
      return;
    }
    if (k === 'Escape' && (this.targeting.targetIds.length > 0 || this.targeting.aimAt || this.targeting.at)) {
      this.targeting = this.targeting.aimAt || this.targeting.at ? { ...this.targeting, aimAt: null, at: null } : NO_TARGETING;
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
    this.steps = this.session.isPlayersTurn && state.phase === 'combat'
      ? castSteps({ runes: this.builder.runes, registry: this.registry, targeting: this.targeting, cands: this.cands, state, wardChosen: this.wardType !== null, name: (id) => this.nameOf(id) })
      : null;
    if (!this.choosingWhere) this.clearHover();
    else if (this.hoverKey) {
      // Power or spell changed: re-aim the hover preview.
      this.hoverKey = '';
      this.hover(this.hoverId, this.hoverSpot);
    }
    const canCast = !!this.preview?.ok && this.session.isPlayersTurn && this.steps?.current === 'ready';

    this.circle.update(this.builder, this.currentPreview, this.wardType, canCast, performance.now() / 1000, this.hint());
    this.renderGuide();
    const verb = this.builder.runes.map((id) => this.registry.get(id)).find((r): r is VerbRune => r?.type === 'verb' && r.power.unit !== 'none') ?? null;
    this.slider.update(this.session.isPlayersTurn ? verb : null, this.power, this.currentPreview?.ok ? this.currentPreview.payNow : null);
    this.energy.update(player, this.currentPreview, state.rules);
    this.passives.update(player, this.preview?.ok ? this.preview.price.total : 0);
    this.sigils.update(this.store.list(), this.builder.isValid);
    this.renderHeld(player.sustained);
    this.renderTurn(state);
    this.timeline.update(state, this.scryPanel.selected);
    this.scryPanel.update(state);
    this.renderFeed(state);
    this.renderResult(state);
    this.scenario.update(state, this.session.playerId);

    this.displayBtn.textContent = `energy: ${this.display} · B`;
    this.root.dataset.display = this.display;
    this.root.classList.toggle('locked', !this.session.isPlayersTurn);
    (this.waitBtn as HTMLButtonElement).disabled = !this.session.isPlayersTurn;
    this.waitBtn.textContent = this.actedThisTurn > 0 ? 'end turn · W' : 'wait · W';
    const st = this.session.strikeTarget();
    this.swordBtn.classList.toggle('ready', this.session.isPlayersTurn && 'id' in st);
    this.swordBtn.title = 'id' in st ? `Strike ${state.casters.find((c) => c.id === st.id)?.name} (${TUNING.sword.reach} m reach)` : st.error;
    (this.swordBtn as HTMLButtonElement).disabled = !this.session.isPlayersTurn;
    this.renderSword(state);
  }

  /** One short line for the circle centre: what to do next, or what the spell will cause. */
  private hint(): string | null {
    if (!this.session.isPlayersTurn || this.builder.isEmpty) return null;
    const st = this.steps;
    if (st && st.current === 'what') return st.where === 'air' && !this.builder.runes.some((id) => this.registry.get(id)?.type === 'target') ? `click what to ${st.verb}` : st.where === 'air' ? 'click a spot' : `click what to ${st.verb}`;
    if (st && st.current === 'where') return st.where === 'throw' ? 'click where it goes' : 'click a spot';
    const p = this.preview;
    if (p?.ok) {
      if (p.collapses) return 'this will kill you';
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
    return null;
  }

  private renderGuide(): void {
    const hovering = !!this.hoverPreview;
    const p = this.hoverPreview ?? (this.steps?.current === 'ready' ? this.preview : null);
    const outcome = describeOutcome(p, this.session.state, this.session.playerId);
    const canCast = !!this.preview?.ok && this.session.isPlayersTurn && this.steps?.current === 'ready';
    this.guide.update(this.steps, outcome, hovering, canCast);
  }

  private renderSword(_state: Encounter): void {
    const me = this.session.player;
    this.swordInfo.textContent = me.sword ? `Sword · strike within ${TUNING.sword.reach} m (F)` : '';
    this.swordInfo.title = 'A physical strike, not magic. Object wards stop it.';
  }

  private renderHeld(sustained: Encounter['casters'][number]['sustained']): void {
    clear(this.held);
    if (this.session.player.soakedTurns > 0) {
      this.held.append(el('div', { class: 'soaked-chip', title: 'Dunked in the river: spells waste more this turn', text: 'Soaked · spells waste more this turn' }));
    }
    for (const s of sustained) {
      const btn = el('button', { class: 'held-chip', type: 'button', title: s.fresh ? 'Raised this turn: it can fall on your next turn' : 'Release this spell' },
        `holding "${s.label}" · −${vael(s.upkeep)}/turn · ${s.fresh ? 'can drop next turn' : 'release'}`);
      (btn as HTMLButtonElement).disabled = !!s.fresh;
      btn.addEventListener('click', () => {
        const r = this.session.release(s.id);
        if (!r.ok) this.say(r.error);
      });
      this.held.append(btn);
    }
  }

  /** Actions the player has taken this turn (they may keep acting when the scenario allows). */
  private get actedThisTurn(): number {
    return this.session.isPlayersTurn ? actionsThisTurn(this.session.state, this.session.player) : 0;
  }

  private renderTurn(state: Encounter): void {
    const round = state.goal ? `Round ${state.round} of ${state.goal.rounds}` : state.suddenDeath ? `Round ${state.round} · sudden death` : `Round ${state.round} of ${TUNING.rounds.count}`;
    const actor = currentActor(state);
    const acted = this.actedThisTurn;
    const strain = this.session.isPlayersTurn && state.rules.strain ? bodyFactors(state, this.session.player).strain : 1;
    const mine = acted > 0 ? `your turn · ${acted} ${acted === 1 ? 'spell' : 'spells'} cast · next costs ×${strain}` : 'your turn';
    const who = state.phase === 'over' ? 'the fight is over' : this.session.isPlayersTurn ? mine : `${actor?.name ?? 'enemy'}'s turn`;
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
    const safe = state.villagers.filter((v) => v.status === 'safe').length;
    const reason = state.result!.reason;
    const how = reason === 'knockout'
      ? (state.goal ? 'You collapsed' : 'Decided by knockout')
      : reason === 'harmLead' ? `Decided on harm dealt after the last round (you ${vael(state.harm.player)}, them ${vael(state.harm.enemy)})`
      : reason === 'rescued' ? `${safe} of ${state.villagers.length} villagers reached the far bank`
      : reason === 'failed' ? `Only ${safe} of ${state.villagers.length} villagers reached the far bank (${state.goal?.needed ?? 0} needed)`
      : 'Decided on energy after the last round';
    const again = el('button', { class: 'chip-btn', type: 'button', text: 'play again · R' });
    again.addEventListener('click', () => {
      this.session.restart();
      this.setBuilder(this.builder.clear());
    });
    const score = state.goal ? crisisScore(state, this.session.playerId) : null;
    const stars = score ? el('div', { class: 'result-stars', text: '★'.repeat(score.stars) + '☆'.repeat(3 - score.stars) }) : null;
    const detail = score
      ? el('div', { class: 'result-detail', text: `Saved ${score.saved} of ${score.total} · ${Math.round(score.energyLeft * 100)}% of your strength left (${Math.round(TUNING.crisis.strengthStar * 100)}% for the third star)` })
      : null;
    this.result.append(
      ...(stars ? [stars] : []),
      el('div', { class: 'result-title', text: reason === 'rescued' ? 'The villagers are safe' : reason === 'failed' ? 'The village is lost' : won ? 'Victory' : state.result!.winner ? 'Defeat' : 'Nobody stands' }),
      el('div', { class: 'result-sub', text: `${how}.` }),
      ...(detail ? [detail] : []),
      again,
    );
  }
}
