import { el } from './dom';

/**
 * The feeling of a draw (spec 6.1): the screen dims, a heartbeat slows, then the energy
 * rushes in. The first draw plays long; every later draw that kills its source plays a
 * short version, so killing never becomes routine.
 */
export class LifeVeil {
  readonly root = el('div', { class: 'life-veil', 'aria-hidden': 'true' }, el('div', { class: 'life-pulse' }));
  private timer: ReturnType<typeof setTimeout> | null = null;

  play(kind: 'first' | 'death'): void {
    if (this.timer) clearTimeout(this.timer);
    this.root.classList.remove('first', 'death');
    // Restart the CSS animation.
    void this.root.offsetWidth;
    this.root.classList.add(kind);
    this.timer = setTimeout(() => this.root.classList.remove('first', 'death'), kind === 'first' ? 3600 : 1500);
  }
}
