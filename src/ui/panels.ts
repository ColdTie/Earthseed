import type { Caster } from '../engine/types';
import { vael } from '../engine/log';
import type { CastPreview } from '../engine/preview';
import { passiveStatus } from '../engine/passives';
import { guardWeight, regenFor, regenWeight } from '../engine/energy';
import { clear, el, svg } from './dom';
import { barSegments } from './energyMath';
import { sigilPath, sigilPoints, type RuneSlot } from './ringLayout';
import type { SavedSigil } from './sigilStore';

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

/** Energy bar with the low and recovery lines, a flickering cost preview and the refund. */
export class EnergyBar {
  readonly root = el('div', { class: 'energy-panel' });
  private readonly name = el('div', { class: 'energy-name' });
  private readonly kept = el('div', { class: 'bar-kept' });
  private readonly cost = el('div', { class: 'bar-cost' });
  private readonly refund = el('div', { class: 'bar-refund' });
  private readonly low = el('div', { class: 'bar-line low', title: 'Low line: below it you are Drained' });
  private readonly rec = el('div', { class: 'bar-line rec', title: 'Recovery line: climb back above it to Rebound' });
  private readonly readout = el('div', { class: 'energy-readout' });
  private readonly note = el('div', { class: 'energy-note' });
  private readonly regen = el('div', { class: 'energy-regen', title: 'Energy back at the start of each of your turns. Physical wards (object, body) weigh it down; elemental wards weigh on your Guard.' });

  constructor() {
    const track = el('div', { class: 'bar-track' }, this.kept, this.cost, this.refund, this.low, this.rec);
    this.root.append(this.name, track, el('div', { class: 'energy-row' }, this.readout, this.note), this.regen);
  }

  update(c: Caster, preview: CastPreview | null, rules?: { regenScale?: number }): void {
    const p = preview?.ok ? preview : null;
    const s = barSegments(c.energy, c.maxEnergy, p?.payNow ?? 0, p?.refund ?? 0);
    this.name.textContent = c.name;
    this.kept.style.width = pct(s.kept);
    this.cost.style.left = pct(s.kept);
    this.cost.style.width = pct(s.cost);
    this.refund.style.left = pct(s.kept);
    this.refund.style.width = pct(s.refund);
    this.low.style.left = pct(s.lowLine);
    this.rec.style.left = pct(s.recoveryLine);
    this.root.classList.toggle('drained', c.energy < c.maxEnergy * s.lowLine);
    this.readout.textContent = `${vael(c.energy)} / ${vael(c.maxEnergy)}`;
    const rw = regenWeight(c);
    const gw = guardWeight(c);
    const weights = [rw > 0.005 ? `regen −${Math.round(rw * 100)}%` : '', gw > 0.005 ? `Guard −${Math.round(gw * 100)}%` : ''].filter(Boolean);
    this.regen.textContent = `+${vael(regenFor(c, rules))} each turn${weights.length ? ` · ward weight: ${weights.join(', ')}` : ''}`;
    this.note.textContent = !p ? '' : p.collapses ? 'you would collapse' : p.drains ? (c.energy < c.maxEnergy * s.lowLine ? 'you stay Drained' : 'you would be Drained') : p.rebounds ? 'Rebound would trigger' : '';
    this.note.className = `energy-note${p?.collapses ? ' warn' : ''}`;
  }
}

const ICONS = {
  quick: 'M13 3L5 13h6l-1 8 8-10h-6z',
  rebound: 'M4 12a8 8 0 1 0 3-6.2 M4 4v4h4',
  composure: 'M12 3l7 4v5c0 4-3 7-7 9-4-2-7-5-7-9V7z M9 12h6',
};

/** Three passive indicators with their current state. */
export class PassiveIcons {
  readonly root = el('div', { class: 'passives' });
  private readonly items: Record<'quick' | 'rebound' | 'composure', { box: HTMLElement; label: HTMLElement }>;

  constructor() {
    const make = (key: keyof typeof ICONS, title: string) => {
      const label = el('span', { class: 'passive-state' });
      const icon = svg('svg', { viewBox: '0 0 24 24', class: 'passive-icon' }, svg('path', { d: ICONS[key] }));
      const box = el('div', { class: `passive ${key}`, title }, icon, el('span', { class: 'passive-name', text: title.split(':')[0]! }), label);
      this.root.append(box);
      return { box, label };
    };
    this.items = {
      quick: make('quick', 'Quick Recovery: big spells refund part of their cost'),
      rebound: make('rebound', 'Rebound: after being Drained, recover for less waste'),
      composure: make('composure', 'Composure: mind defense (Guard)'),
    };
  }

  update(c: Caster, previewCost: number): void {
    const s = passiveStatus(c, previewCost);
    const q = this.items.quick;
    q.box.dataset.state = s.quickRecovery.qualifies ? 'on' : 'idle';
    q.label.textContent = s.quickRecovery.qualifies ? `${Math.round(s.quickRecovery.share * 100)}% back` : `≥ ${vael(s.quickRecovery.threshold)}`;
    const r = this.items.rebound;
    r.box.dataset.state = s.rebound.phase === 'active' ? 'on' : s.rebound.phase === 'primed' ? 'primed' : s.rebound.phase === 'cooldown' ? 'cool' : 'idle';
    r.label.textContent =
      s.rebound.phase === 'active' ? `active · ${s.rebound.turns}`
      : s.rebound.phase === 'primed' ? 'primed'
      : s.rebound.phase === 'cooldown' ? `rest · ${s.rebound.turns}`
      : 'ready';
    const m = this.items.composure;
    m.box.dataset.state = s.composure.open ? 'open' : 'idle';
    m.label.textContent = s.composure.open ? `open · ${Math.round(s.composure.guard)}` : `guard ${Math.round(s.composure.guard)}`;
  }
}

/** Saved sigils as mini sigils with number keys, plus a save button. */
export class SigilBar {
  readonly root = el('div', { class: 'sigil-bar' });
  private readonly list = el('div', { class: 'sigil-list' });
  private readonly saveBtn = el('button', { class: 'sigil-save', type: 'button', text: '+ save spell' });

  constructor(
    private readonly slots: readonly RuneSlot[],
    private readonly handlers: { onLoad(s: SavedSigil): void; onSave(): void; onDelete(s: SavedSigil): void },
  ) {
    this.root.append(el('div', { class: 'sigil-title', text: 'Saved sigils' }), this.list, this.saveBtn);
    this.saveBtn.addEventListener('click', () => handlers.onSave());
  }

  update(sigils: readonly SavedSigil[], canSave: boolean): void {
    clear(this.list);
    sigils.forEach((s, k) => {
      const mini = svg('svg', { viewBox: '0 0 64 64', class: 'mini-sigil' },
        svg('circle', { cx: 32, cy: 32, r: 29, class: 'mini-ring' }),
        svg('path', { d: sigilPath(sigilPoints(s.runes, this.slots), 64), class: 'mini-line' }),
      );
      const del = el('button', { class: 'sigil-del', type: 'button', title: `Forget ${s.name}`, text: '×' });
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.handlers.onDelete(s);
      });
      const item = el('div', { class: 'sigil-item', role: 'button', tabindex: 0, title: s.runes.join(' ') },
        el('span', { class: 'sigil-key', text: String(k + 1) }), mini, el('span', { class: 'sigil-name', text: s.name }), del);
      item.addEventListener('click', () => this.handlers.onLoad(s));
      this.list.append(item);
    });
    if (sigils.length === 0) this.list.append(el('div', { class: 'sigil-empty', text: 'Build a spell, then save it here.' }));
    (this.saveBtn as HTMLButtonElement).disabled = !canSave;
  }
}
