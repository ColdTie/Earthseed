import { CAMPAIGN, campaignOrder, type ChapterDef } from '../data/campaign';
import type { KeyValueStore } from '../ui/sigilStore';

const KEY = 'magic-engine.campaign.v1';

/** The one save: which adventures have been won. Everything else (runes, locks) is derived. */
export class CampaignProgress {
  private won: string[];

  constructor(private readonly storage: KeyValueStore | null, private readonly campaign: readonly ChapterDef[] = CAMPAIGN) {
    this.won = this.read();
  }

  private read(): string[] {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return [];
      const p = JSON.parse(raw) as { won?: unknown };
      return Array.isArray(p.won) ? p.won.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private write(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify({ won: this.won }));
    } catch {
      // Blocked storage: the run is remembered for this page only.
    }
  }

  hasWon(id: string): boolean {
    return this.won.includes(id);
  }

  markWon(id: string): void {
    if (this.won.includes(id)) return;
    this.won.push(id);
    this.write();
  }

  /** An adventure opens when the one before it in campaign order is won (the first is always open). */
  isOpen(id: string): boolean {
    const order = campaignOrder(this.campaign);
    const at = order.findIndex((a) => a.id === id);
    if (at < 0) return true; // not in the campaign: free play
    if (at === 0) return true;
    return this.hasWon(order[at - 1]!.id);
  }

  /** The next adventure to play: the first not yet won, or null when the campaign is done. */
  next(): string | null {
    return campaignOrder(this.campaign).find((a) => !this.hasWon(a.id))?.id ?? null;
  }

  get complete(): boolean {
    return this.next() === null;
  }

  wonIds(): string[] {
    return [...this.won];
  }

  /** Start over: forget every win. */
  reset(): void {
    this.won = [];
    this.write();
  }
}
