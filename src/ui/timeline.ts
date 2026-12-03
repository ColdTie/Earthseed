import type { RuneRegistry } from '../data/runes';
import { WARDS } from '../data/wards';
import type { Encounter } from '../engine/types';
import { currentActor } from '../engine/turns';
import { knownLayers, readableWards, LAYERS, shownIntent } from '../engine/scry';
import { clear, el, svg } from './dom';
import { formatPower } from './power';
import type { VerbRune } from '../data/runes';

/**
 * Initiative order across the top. Each enemy shows its intent as runes,
 * blurred until scried (spec 10). Clicking a chip picks it for scrying.
 */
export class Timeline {
  readonly root = el('div', { class: 'timeline' });

  constructor(
    private readonly registry: RuneRegistry,
    private readonly observerId: string,
    private readonly onPick: (id: string) => void,
  ) {}

  update(state: Encounter, selected: string | null): void {
    clear(this.root);
    const actor = currentActor(state);
    for (const id of state.order) {
      const c = state.casters.find((x) => x.id === id);
      if (!c) continue;
      const chip = el('div', {
        class: `tl-chip ${c.side}${actor?.id === id ? ' now' : ''}${c.knockedOut ? ' down' : ''}${selected === id ? ' picked' : ''}`,
        role: c.side !== 'player' ? 'button' : undefined,
        title: c.side !== 'player' ? `Scry ${c.name}` : c.name,
      });
      chip.append(el('div', { class: 'tl-name', text: c.name }));
      if (c.trueName && knownLayers(state, this.observerId, id).has('name')) chip.append(el('div', { class: 'tl-true-name', title: 'Their true name: spells at the body skip their wards.', text: c.trueName }));
      // Every mage's ward rules are visible (the shell is the rule); strength needs scrying. Mist hides them (spec 8.2).
      const readable = readableWards(state, this.observerId, id);
      for (const w of readable.wards) {
        chip.append(el('div', { class: `tl-rule${w.broken ? ' broken' : ''}`, title: w.broken ? `${WARDS[w.type].name}: broken` : `${WARDS[w.type].name}. The hole: ${WARDS[w.type].holes}.`, text: `“${WARDS[w.type].rule}”` }));
      }
      if (readable.hidden > 0) chip.append(el('div', { class: 'tl-rule hidden', title: 'In the mist, ward rules cannot be read. Scry the wards layer, or hit them and read which rule answers.', text: readable.hidden > 1 ? `${readable.hidden} rules hidden in the mist` : 'a rule hidden in the mist' }));
      if (c.counter && !c.knockedOut) chip.append(el('div', { class: 'tl-counter', title: 'Holding a counter: the next spell aimed at this mage may unravel. Its strength needs scrying.', text: 'holding a counter' }));
      if (c.broken && !c.knockedOut) chip.append(el('div', { class: 'tl-broken', title: `Mind broken by a duel: ${c.broken.turnsLeft} turns left.`, text: `mind broken · ${c.broken.turnsLeft}` }));
      if (c.side !== 'player' && !c.knockedOut) {
        const known = knownLayers(state, this.observerId, id);
        chip.append(this.intentRow(state, id));
        const pips = el('div', { class: 'tl-pips', title: 'What you know: wards, energy, intent, stats' });
        for (const layer of LAYERS) pips.append(el('span', { class: `pip${known.has(layer) ? ' on' : ''}`, title: layer }));
        chip.append(pips);
        chip.addEventListener('click', () => this.onPick(id));
      } else if (c.knockedOut) {
        chip.append(el('div', { class: 'tl-intent', text: c.knockedOut === 'offTile' ? 'off the edge' : 'collapsed' }));
      }
      this.root.append(chip);
    }
  }

  private intentRow(state: Encounter, id: string): HTMLElement {
    const shown = shownIntent(state, this.observerId, id);
    const clearView = !!shown?.seen;
    const row = el('div', { class: `tl-intent${clearView ? '' : ' blurred'}`, title: clearView ? 'Their committed move. A feinting mage shows a decoy here; only a won mind duel shows the truth.' : 'Blurred until scried.' });
    if (!shown) {
      row.textContent = '…';
      return row;
    }
    const a = shown.action;
    if (a.type === 'cast') {
      const glyphs = el('span', { class: 'tl-glyphs' });
      for (const r of a.runes) {
        const rune = this.registry.get(r);
        if (!rune) continue;
        glyphs.append(svg('svg', { viewBox: '0 0 24 24', class: `tl-glyph ${rune.type}` }, svg('path', { d: rune.glyph })));
      }
      row.append(glyphs);
      if (clearView) {
        const verb = a.runes.map((r) => this.registry.get(r)).find((r): r is VerbRune => r?.type === 'verb' && r.power.unit !== 'none');
        const target = a.params.aimAt ?? a.params.targetIds?.[0];
        const who = target ? state.casters.find((c) => c.id === target)?.name ?? state.objects.find((o) => o.id === target)?.name ?? target : '';
        const power = verb ? formatPower(verb, a.params.power) : '';
        row.append(el('span', { class: 'tl-detail', text: [a.runes.join(' '), who && `→ ${who}`, power].filter(Boolean).join(' ') }));
      }
    } else {
      const word: Record<string, string> = { release: 'release', flee: 'flee', counter: 'hold a counter', duel: 'mind duel', strike: 'strike' };
      row.append(el('span', { class: 'tl-detail', text: word[a.type] ?? 'wait' }));
    }
    return row;
  }
}
