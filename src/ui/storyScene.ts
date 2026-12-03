import { clear, el } from './dom';

/**
 * A quiet story scene (spec 6.1): a few pages of text over the arena, one at a time.
 * Space, Enter or a click turns the page; the last page closes it.
 */
export class StoryScene {
  readonly root = el('div', { class: 'story hidden', role: 'dialog', 'aria-label': 'Story' });
  private readonly text = el('div', { class: 'story-text' });
  private readonly next = el('button', { class: 'chip-btn story-next', type: 'button' });
  private pages: readonly string[] = [];
  private page = 0;
  private onDone: (() => void) | null = null;

  constructor() {
    const card = el('div', { class: 'story-card' }, this.text, this.next);
    this.root.append(card);
    this.next.addEventListener('click', () => this.advance());
  }

  get open(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(pages: readonly string[], onDone?: () => void): void {
    if (pages.length === 0) {
      onDone?.();
      return;
    }
    this.pages = pages;
    this.page = 0;
    this.onDone = onDone ?? null;
    this.root.classList.remove('hidden');
    this.render();
  }

  /** Turn the page; returns false when nothing is open. */
  advance(): boolean {
    if (!this.open) return false;
    this.page += 1;
    if (this.page >= this.pages.length) {
      this.root.classList.add('hidden');
      const done = this.onDone;
      this.onDone = null;
      done?.();
      return true;
    }
    this.render();
    return true;
  }

  private render(): void {
    clear(this.text);
    for (const line of (this.pages[this.page] ?? '').split('\n')) this.text.append(el('p', { text: line }));
    this.next.textContent = this.page === this.pages.length - 1 ? 'begin · space' : 'continue · space';
  }
}
