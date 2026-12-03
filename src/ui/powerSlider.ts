import type { VerbRune } from '../data/runes';
import { vael } from '../engine/log';
import { el } from './dom';
import { clampPower, formatPower } from './power';

/** Power slider: one setting for the whole spell, in the first verb's unit, with the live cost. */
export class PowerSlider {
  readonly root = el('div', { class: 'power hidden' });
  private readonly input = el('input', { type: 'range', min: 0, max: 1, step: 0.01, class: 'power-input', 'aria-label': 'Power' });
  private readonly value = el('span', { class: 'power-value' });
  private readonly cost = el('span', { class: 'power-cost' });

  constructor(onChange: (p: number) => void) {
    this.root.append(el('span', { class: 'power-label', text: 'power' }), this.input, el('div', { class: 'power-readout' }, this.value, this.cost));
    this.input.addEventListener('input', () => onChange(clampPower(Number(this.input.value))));
  }

  update(verb: VerbRune | null, power: number, cost: number | null): void {
    this.root.classList.toggle('hidden', !verb);
    if (!verb) return;
    this.input.value = String(power);
    this.value.textContent = formatPower(verb, power);
    this.cost.textContent = cost === null ? '' : cost < 1 ? 'free' : `−${vael(cost)}`;
  }
}
