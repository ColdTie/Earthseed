import { CAMPAIGN, type ChapterDef } from '../data/campaign';
import type { ScenarioDef } from '../data/scenarios';
import type { RuneRegistry } from '../data/runes';
import type { CampaignProgress } from '../game/campaign';
import { el } from './dom';

/** What an adventure card says. Pure, so it can be tested without a DOM. */
export interface AdventureCard {
  id: string;
  title: string;
  summary: string;
  goal: string;
  clock: string;
  /** Runes this adventure introduces, as words. */
  runes: string[];
  open: boolean;
  won: boolean;
  /** Why it is closed ("win X first"), or empty. */
  lockedBy: string;
}

export interface ChapterCards {
  chapter: ChapterDef;
  cards: AdventureCard[];
}

export function adventureCards(scenarios: readonly ScenarioDef[], progress?: CampaignProgress, registry?: RuneRegistry, campaign: readonly ChapterDef[] = CAMPAIGN): ChapterCards[] {
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const out: ChapterCards[] = [];
  let previous: ScenarioDef | null = null;
  for (const chapter of campaign) {
    const cards: AdventureCard[] = [];
    for (const a of chapter.adventures) {
      const s = byId.get(a.id);
      if (!s) continue;
      const open = progress?.isOpen(s.id) ?? true;
      cards.push({
        id: s.id,
        title: s.title,
        summary: s.summary,
        goal: s.goal.text,
        clock: `${s.rounds} rounds`,
        runes: a.runes.map((r) => registry?.get(r)?.word ?? r),
        open,
        won: progress?.hasWon(s.id) ?? false,
        lockedBy: open ? '' : `win “${previous?.title ?? 'the one before'}” first`,
      });
      previous = s;
    }
    if (cards.length > 0) out.push({ chapter, cards });
  }
  return out;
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

export interface AdventureSelectHandlers {
  onPick(id: string): void;
  /** Start the campaign over (forget wins and the life ledger). */
  onReset?(): void;
  /** A line under the heading: what the forest looks like now (spec 6), or empty. */
  note?: string;
}

/** The entry screen: chapters, each with its adventures as cards; picking an open one starts it. */
export class AdventureSelect {
  readonly root = el('div', { class: 'adventure-select', role: 'dialog', 'aria-label': 'Choose an adventure' });

  constructor(scenarios: readonly ScenarioDef[], handlers: AdventureSelectHandlers, progress?: CampaignProgress, registry?: RuneRegistry) {
    const chapters = adventureCards(scenarios, progress, registry);
    this.root.append(
      el('div', { class: 'adventure-heading', text: 'Choose an adventure' }),
      el('div', { class: 'adventure-sub', text: 'Every spell costs real energy, priced by physics and paid from your body. Each adventure is a situation with a goal; win one to open the next.' }),
    );
    if (handlers.note) this.root.append(el('div', { class: 'adventure-note', text: handlers.note }));
    for (const { chapter, cards } of chapters) {
      const list = el('div', { class: 'adventure-list' });
      for (const card of cards) {
        const btn = el('button', { class: `adventure-card${card.won ? ' won' : ''}${card.open ? '' : ' locked'}`, type: 'button', 'data-adventure': card.id },
          el('div', { class: 'adventure-title', text: `${card.won ? '✓ ' : ''}${card.title}` }),
          el('div', { class: 'adventure-summary', text: card.summary }),
          el('div', { class: 'adventure-meta', text: `${card.goal} · ${card.clock}` }),
        );
        if (card.runes.length > 0) btn.append(el('div', { class: 'adventure-runes', text: `new runes: ${card.runes.join(', ')}` }));
        if (!card.open) {
          btn.append(el('div', { class: 'adventure-lock', text: card.lockedBy }));
          (btn as HTMLButtonElement).disabled = true;
        }
        btn.addEventListener('click', () => handlers.onPick(card.id));
        list.append(btn);
      }
      this.root.append(
        el('div', { class: 'chapter' },
          el('div', { class: 'chapter-title', text: chapter.title }),
          el('div', { class: 'chapter-blurb', text: chapter.blurb }),
          list,
        ),
      );
    }
    if (handlers.onReset) {
      const reset = el('button', { class: 'chip-btn adventure-reset', type: 'button', text: progress?.wonIds().length ? 'start the campaign over' : 'nothing saved yet' });
      (reset as HTMLButtonElement).disabled = !progress?.wonIds().length;
      reset.addEventListener('click', () => handlers.onReset?.());
      this.root.append(reset);
    }
  }
}
