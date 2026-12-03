import { clear, el } from './dom';

export interface OverlapItem {
  id: string;
  label: string;
  detail: string;
  role: 'target' | 'aim' | 'verb';
}

/** Small popover listing candidates that overlap on screen. */
export class OverlapList {
  readonly root = el('div', { class: 'overlap hidden', role: 'listbox' });
  private onPick: ((id: string) => void) | null = null;

  get open(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(items: OverlapItem[], x: number, y: number, onPick: (id: string) => void, title = 'Which one?'): void {
    clear(this.root);
    this.onPick = onPick;
    this.root.append(el('div', { class: 'overlap-title', text: title }));
    items.forEach((it, k) => {
      const row = el('button', { class: `overlap-item ${it.role}`, type: 'button', role: 'option' },
        el('span', { class: 'overlap-key', text: String(k + 1) }),
        el('span', { class: 'overlap-label', text: it.label }),
        el('span', { class: 'overlap-detail', text: it.detail }));
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pick(it.id);
      });
      this.root.append(row);
    });
    this.root.style.left = `${Math.min(x + 12, window.innerWidth - 220)}px`;
    this.root.style.top = `${Math.min(y + 12, window.innerHeight - 40 - items.length * 34)}px`;
    this.root.classList.remove('hidden');
    this.items = items;
  }

  private items: OverlapItem[] = [];

  /** Number keys pick from the open list. Returns true if handled. */
  key(k: string): boolean {
    if (!this.open) return false;
    if (k === 'Escape') {
      this.hide();
      return true;
    }
    const n = Number(k);
    const it = this.items[n - 1];
    if (it) {
      this.pick(it.id);
      return true;
    }
    return false;
  }

  private pick(id: string): void {
    const cb = this.onPick;
    this.hide();
    cb?.(id);
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.onPick = null;
  }
}
