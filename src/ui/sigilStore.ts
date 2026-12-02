import { TUNING } from '../data/tuning';

export interface SavedSigil {
  name: string;
  runes: string[];
}

/** Minimal storage surface (localStorage-compatible) so tests can inject a fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'magic-engine.sigils.v1';

function isSigil(x: unknown): x is SavedSigil {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  return typeof s.name === 'string' && Array.isArray(s.runes) && s.runes.every((r) => typeof r === 'string');
}

/** Saved sigils. Every read and write is guarded: broken or blocked storage just means "none saved". */
export class SigilStore {
  private cache: SavedSigil[];

  constructor(private readonly storage: KeyValueStore | null) {
    this.cache = this.read();
  }

  private read(): SavedSigil[] {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isSigil).slice(0, TUNING.ui.maxSigils) : [];
    } catch {
      return [];
    }
  }

  private write(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.cache));
    } catch {
      // Storage full or blocked: keep the in-memory copy.
    }
  }

  list(): SavedSigil[] {
    return this.cache.map((s) => ({ name: s.name, runes: [...s.runes] }));
  }

  /** Save under a name. A repeated name replaces the old sigil. Returns false when full. */
  save(name: string, runes: readonly string[]): boolean {
    const clean = name.trim() || runes.join(' ');
    const existing = this.cache.findIndex((s) => s.name === clean);
    if (existing >= 0) {
      this.cache[existing] = { name: clean, runes: [...runes] };
    } else {
      if (this.cache.length >= TUNING.ui.maxSigils) return false;
      this.cache.push({ name: clean, runes: [...runes] });
    }
    this.write();
    return true;
  }

  remove(name: string): void {
    this.cache = this.cache.filter((s) => s.name !== name);
    this.write();
  }
}
