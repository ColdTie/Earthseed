import type { KeyValueStore } from '../ui/sigilStore';

/** What the campaign remembers about drawing life (spec 6): hidden from the player, never shown as a number. */
export interface LifeRecord {
  /** Joules of life drawn across the campaign, deaths included. */
  debt: number;
  /** Sources drawn to death. */
  lives: number;
  /** The mentor's lesson is done: the player knows the secret. */
  learned: boolean;
  /** The first draw has been felt (the long dimming plays once). */
  firstDraw: boolean;
  /** Breaking a mind is learned (spec 6.2). */
  breakLearned: boolean;
}

const KEY = 'magic-engine.life.v1';
const EMPTY: LifeRecord = { debt: 0, lives: 0, learned: false, firstDraw: false, breakLearned: false };

/** The life debt, kept across encounters and adventures. Guarded like the sigil store: broken storage means a clean slate. */
export class LifeLedger {
  private record: LifeRecord;

  constructor(private readonly storage: KeyValueStore | null) {
    this.record = this.read();
  }

  private read(): LifeRecord {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return { ...EMPTY };
      const p = JSON.parse(raw) as Partial<LifeRecord>;
      return {
        debt: typeof p.debt === 'number' && p.debt >= 0 ? p.debt : 0,
        lives: typeof p.lives === 'number' && p.lives >= 0 ? p.lives : 0,
        learned: p.learned === true,
        firstDraw: p.firstDraw === true,
        breakLearned: p.breakLearned === true,
      };
    } catch {
      return { ...EMPTY };
    }
  }

  private write(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.record));
    } catch {
      // Blocked storage: keep the in-memory record.
    }
  }

  get debt(): number {
    return this.record.debt;
  }

  get lives(): number {
    return this.record.lives;
  }

  get learned(): boolean {
    return this.record.learned;
  }

  get firstDraw(): boolean {
    return this.record.firstDraw;
  }

  addDraw(amount: number): void {
    this.record.debt += Math.max(0, amount);
    this.write();
  }

  addDeath(extraDebt: number): void {
    this.record.lives += 1;
    this.record.debt += Math.max(0, extraDebt);
    this.write();
  }

  markLearned(): void {
    this.record.learned = true;
    this.write();
  }

  get breakLearned(): boolean {
    return this.record.breakLearned;
  }

  markBreakLearned(): void {
    this.record.breakLearned = true;
    this.write();
  }

  markFirstDraw(): void {
    this.record.firstDraw = true;
    this.write();
  }

  snapshot(): LifeRecord {
    return { ...this.record };
  }
}
