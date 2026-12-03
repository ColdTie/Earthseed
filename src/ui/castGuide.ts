import { clear, el } from './dom';
import type { Steps } from './castSteps';
import type { OutcomeLine } from './outcome';

/**
 * The cast guide: what to click next, the steps so far, the power slider, and
 * what the spell will do (for the spot under the mouse while you choose one).
 */
export class CastGuide {
  readonly root = el('div', { class: 'panel cast-guide' });
  private readonly prompt = el('div', { class: 'guide-prompt' });
  private readonly list = el('ol', { class: 'guide-steps' });
  private readonly outcome = el('div', { class: 'guide-outcome' });
  private readonly castBtn = el('button', { class: 'guide-cast', type: 'button', text: 'Cast · Space' });

  constructor(slider: HTMLElement, onCast: () => void) {
    this.root.append(this.prompt, this.list, slider, this.outcome, this.castBtn);
    this.castBtn.addEventListener('click', onCast);
  }

  update(steps: Steps | null, outcome: OutcomeLine[], hovering: boolean, canCast: boolean): void {
    this.root.classList.toggle('hidden', !steps);
    if (!steps) return;
    this.prompt.textContent = steps.prompt;
    this.root.dataset.step = steps.current;
    clear(this.list);
    for (const s of steps.steps) {
      const now = !s.done && steps.steps.find((x) => !x.done && !x.optional) === s;
      const li = el('li', { class: `guide-step${s.done ? ' done' : ''}${now ? ' now' : ''}${s.optional && !s.done ? ' optional' : ''}` },
        el('span', { class: 'guide-mark', text: s.done ? '✓' : now ? '›' : '·' }),
        el('span', { class: 'guide-label', text: s.optional && !s.done ? `${s.label} (optional)` : s.label }),
        el('span', { class: 'guide-value', text: s.value ?? '' }),
      );
      this.list.append(li);
    }
    clear(this.outcome);
    if (outcome.length > 0) {
      if (hovering) this.outcome.append(el('div', { class: 'guide-if', text: 'If you click here:' }));
      for (const l of outcome) this.outcome.append(el('div', { class: `guide-line ${l.tone}`, text: l.text }));
    }
    (this.castBtn as HTMLButtonElement).disabled = !canCast;
    this.castBtn.classList.toggle('hidden', steps.steps.length === 1);
  }
}
