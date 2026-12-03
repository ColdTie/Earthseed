import { TUNING } from '../data/tuning';
import { WARDS } from '../data/wards';
import type { Encounter } from '../engine/types';
import { vael } from '../engine/log';
import { baseGuard, composureKeepShare, guard, quickRecoveryShare, reboundWasteCut } from '../engine/passives';
import { guardWeight, isDrained, regenFor, regenWeight } from '../engine/energy';
import { canScry, knownLayers, LAYERS, layersFor, scryCost } from '../engine/scry';
import type { GameSession } from '../game/session';
import { clear, el } from './dom';

const LAYER_LABEL: Record<(typeof LAYERS)[number], string> = {
  wards: 'ward strength',
  energy: 'energy',
  intent: 'intent',
  stats: 'stats & passives',
};

/** Scrying: pick a mage, choose a spend, see what it reaches, then read what you learned. */
export class ScryPanel {
  readonly root = el('div', { class: 'panel scry hidden' });
  private target: string | null = null;
  private spend: number = TUNING.scry.defaultSpend;
  private readonly body = el('div', { class: 'scry-body' });

  constructor(private readonly session: GameSession, private readonly onChange: () => void) {
    const close = el('button', { class: 'scry-close', type: 'button', title: 'Close (S or right-click)', text: '×' });
    close.addEventListener('click', () => this.toggle(false));
    this.root.append(el('div', { class: 'scry-title' }, el('span', { text: 'Scry · read a mind' }), close), this.body);
  }

  get open(): boolean {
    return !this.root.classList.contains('hidden');
  }

  get selected(): string | null {
    return this.open ? this.target : null;
  }

  toggle(force?: boolean): void {
    const show = force ?? !this.open;
    this.root.classList.toggle('hidden', !show);
    if (show && !this.target) this.target = this.firstFoe();
    this.onChange();
  }

  pick(id: string): void {
    const c = this.session.state.casters.find((x) => x.id === id);
    if (!c || c.side === this.session.player.side) return;
    this.target = id;
    if (!this.open) this.root.classList.remove('hidden');
    this.onChange();
  }

  private firstFoe(): string | null {
    return this.session.state.casters.find((c) => c.side !== this.session.player.side && !c.knockedOut)?.id ?? null;
  }

  update(state: Encounter): void {
    if (!this.open) return;
    clear(this.body);
    const t = state.casters.find((c) => c.id === this.target);
    if (!t) {
      this.body.append(el('div', { class: 'scry-hint', text: 'Click an enemy on the timeline or in the scene.' }));
      return;
    }
    const me = this.session.player;
    const blocked = !this.session.isPlayersTurn ? 'Wait for your turn.' : canScry(state, me.id, t.id);

    // Spend and reach.
    const reach = layersFor(t, this.spend);
    const slider = el('input', { type: 'range', min: 0, max: Math.max(TUNING.scry.spendStep * 10, Math.ceil(scryCost(t, TUNING.scry.layers) * 1.3)), step: TUNING.scry.spendStep, value: this.spend, class: 'scry-input', 'aria-label': 'Scry spend' });
    slider.addEventListener('input', () => {
      this.spend = Number((slider as HTMLInputElement).value);
      this.onChange();
    });
    const steps = el('div', { class: 'scry-steps' });
    LAYERS.forEach((layer, k) => {
      steps.append(el('span', { class: `scry-step${k < reach ? ' on' : ''}`, title: `${vael(scryCost(t, k + 1))}`, text: LAYER_LABEL[layer] }));
    });
    const go = el('button', { class: 'chip-btn scry-go', type: 'button', text: `scry ${t.name} · ${vael(this.spend)}` });
    (go as HTMLButtonElement).disabled = !!blocked || this.spend <= 0;
    go.addEventListener('click', () => {
      const r = this.session.scry(t.id, this.spend);
      if (!r.ok) this.body.append(el('div', { class: 'scry-hint warn', text: r.error }));
      this.onChange();
    });
    this.body.append(
      el('div', { class: 'scry-row' }, el('span', { class: 'scry-target', text: t.name }), el('span', { class: 'scry-guard', text: `Guard ${Math.round(guard(t))}${isDrained(t) ? ' (open mind)' : guardWeight(t) > 0.005 ? ` (wards −${Math.round(guardWeight(t) * 100)}%)` : ''}` })),
      slider,
      steps,
      el('div', { class: 'scry-note', text: 'The spend wavers a little: a hidden roll. Scrying does not use your turn.' }),
      go,
    );
    if (blocked) this.body.append(el('div', { class: 'scry-hint', text: blocked }));

    // What you know.
    const known = knownLayers(state, me.id, t.id);
    const card = el('div', { class: 'scry-card' });
    card.append(el('div', { class: 'scry-card-title', text: 'What you know' }));
    const line = (label: string, value: Node | string) => card.append(el('div', { class: 'scry-line' }, el('span', { class: 'scry-k', text: label }), typeof value === 'string' ? el('span', { text: value }) : value));
    const unknown = '?';
    line('wards', known.has('wards')
      ? t.wards.map((w) => `${WARDS[w.type].name.toLowerCase()} ${w.broken ? 'broken' : vael(w.pool)}`).join(' · ') || 'none'
      : t.wards.length ? `${t.wards.map((w) => WARDS[w.type].name.toLowerCase()).join(' · ')} (strength ${unknown})` : 'none');
    if (known.has('energy')) {
      const bar = el('div', { class: 'scry-bar' }, el('div', { class: 'scry-bar-fill' }));
      (bar.firstChild as HTMLElement).style.width = `${(100 * t.energy) / t.maxEnergy}%`;
      line('energy', el('span', { class: 'scry-energy' }, bar, el('span', { text: ` ${vael(t.energy)} / ${vael(t.maxEnergy)}` })));
    } else line('energy', unknown);
    line('intent', known.has('intent') ? 'see the timeline' : unknown);
    line('stats', known.has('stats')
      ? `stores ${t.stats.stores} · fitness ${t.stats.fitness} · mind ${t.stats.mind} · regen +${vael(regenFor(t))}${regenWeight(t) > 0.005 ? ` (wards −${Math.round(regenWeight(t) * 100)}%)` : ''} · refund ${Math.round(quickRecoveryShare(t) * 100)}% · rebound −${Math.round(reboundWasteCut(t) * 100)}% waste · keeps ${Math.round(composureKeepShare(t) * 100)}% Guard`
      : unknown);
    this.body.append(card);
  }
}
