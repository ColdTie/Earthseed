import type { ScenarioDef } from '../data/scenarios';
import { el } from './dom';

/** What an adventure card says. Pure, so it can be tested without a DOM. */
export interface AdventureCard {
  id: string;
  title: string;
  summary: string;
  goal: string;
  clock: string;
}

export function adventureCards(scenarios: readonly ScenarioDef[]): AdventureCard[] {
  return scenarios.map((s) => ({ id: s.id, title: s.title, summary: s.summary, goal: s.goal.text, clock: `${s.rounds} rounds` }));
}

/** The page's query string names the adventure to play; nothing named means "show the picker". */
export function adventureFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get('adventure');
  return id && id.trim() ? id.trim() : null;
}

export function searchForAdventure(id: string): string {
  const q = new URLSearchParams();
  q.set('adventure', id);
  return `?${q.toString()}`;
}

/** The entry screen: one card per adventure; picking one starts it. */
export class AdventureSelect {
  readonly root = el('div', { class: 'adventure-select', role: 'dialog', 'aria-label': 'Choose an adventure' });

  constructor(scenarios: readonly ScenarioDef[], onPick: (id: string) => void) {
    const list = el('div', { class: 'adventure-list' });
    for (const card of adventureCards(scenarios)) {
      const btn = el('button', { class: 'adventure-card', type: 'button', 'data-adventure': card.id },
        el('div', { class: 'adventure-title', text: card.title }),
        el('div', { class: 'adventure-summary', text: card.summary }),
        el('div', { class: 'adventure-meta', text: `${card.goal} · ${card.clock}` }),
      );
      btn.addEventListener('click', () => onPick(card.id));
      list.append(btn);
    }
    this.root.append(
      el('div', { class: 'adventure-heading', text: 'Choose an adventure' }),
      el('div', { class: 'adventure-sub', text: 'Every spell costs real energy, priced by physics and paid from your body. Each adventure is a situation with a goal.' }),
      list,
    );
  }
}
