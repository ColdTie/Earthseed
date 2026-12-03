import { TUNING } from '../data/tuning';

export interface SavedSigil {
  name: string;
  runes: string[];
  /** The player's signature spell: at most one, shown first and starred (spec 4.8). */
  signature?: boolean;
}

/** Minimal storage surface (localStorage-compatible) so tests can inject a fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'magic-engine.sigils.v1';
const RECENT_KEY = 'magic-engine.recent.v1';

function isSigil(x: unknown): x is SavedSigil {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  return typeof s.name === 'string' && Array.isArray(s.runes) && s.runes.every((r) => typeof r === 'string')
    && (s.signature === undefined || typeof s.signature === 'boolean');
}

function isRunes(x: unknown): x is string[] {
  return Array.isArray(x) && x.every((r) => typeof r === 'string');
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((r, k) => r === b[k]);

/**
 * Saved sigils and recent spells. Every read and write is guarded: broken or blocked
 * storage just means "none saved". Saved sigils are named; one may be the signature.
 */
export class SigilStore {
  private cache: SavedSigil[];
  private recentCache: string[][];

  constructor(private readonly storage: KeyValueStore | null) {
    this.cache = this.read(KEY, isSigil).slice(0, TUNING.ui.maxSigils);
    this.recentCache = this.read(RECENT_KEY, isRunes).slice(0, TUNING.ui.maxRecent);
  }

  private read<T>(key: string, check: (x: unknown) => x is T): T[] {
    try {
      const raw = this.storage?.getItem(key);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(check) : [];
    } catch {
      return [];
    }
  }

  private write(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.cache));
      this.storage?.setItem(RECENT_KEY, JSON.stringify(this.recentCache));
    } catch {
      // Storage full or blocked: keep the in-memory copy.
    }
  }

  /** Saved sigils, the signature first. */
  list(): SavedSigil[] {
    const copy = (s: SavedSigil): SavedSigil => (s.signature ? { name: s.name, runes: [...s.runes], signature: true } : { name: s.name, runes: [...s.runes] });
    return [...this.cache.filter((s) => s.signature), ...this.cache.filter((s) => !s.signature)].map(copy);
  }

  /** The signature spell, if one is set. */
  get signature(): SavedSigil | null {
    const s = this.cache.find((x) => x.signature);
    return s ? { name: s.name, runes: [...s.runes], signature: true } : null;
  }

  /** Save under a name (blank means the spell's own words). A repeated name replaces the old sigil. Returns false when full. */
  save(name: string, runes: readonly string[]): boolean {
    const clean = name.trim() || runes.join(' ');
    const existing = this.cache.findIndex((s) => s.name === clean);
    if (existing >= 0) {
      this.cache[existing] = { ...this.cache[existing]!, name: clean, runes: [...runes] };
    } else {
      if (this.cache.length >= TUNING.ui.maxSigils) return false;
      this.cache.push({ name: clean, runes: [...runes] });
    }
    this.write();
    return true;
  }

  /** The saved sigil whose runes match, if any. */
  find(runes: readonly string[]): SavedSigil | null {
    const s = this.cache.find((x) => same(x.runes, runes));
    return s ? { name: s.name, runes: [...s.runes], ...(s.signature ? { signature: true } : {}) } : null;
  }

  /** Make this sigil the signature (or clear it when it already is). Exactly one at a time. */
  setSignature(name: string): void {
    const target = this.cache.find((s) => s.name === name);
    if (!target) return;
    const was = !!target.signature;
    for (const s of this.cache) delete s.signature;
    if (!was) target.signature = true;
    this.write();
  }

  remove(name: string): void {
    this.cache = this.cache.filter((s) => s.name !== name);
    this.write();
  }

  /** Remember a cast spell: most recent first, no repeats, a short list. */
  noteCast(runes: readonly string[]): void {
    if (runes.length === 0) return;
    this.recentCache = [[...runes], ...this.recentCache.filter((r) => !same(r, runes))].slice(0, TUNING.ui.maxRecent);
    this.write();
  }

  /** Recent spells that are not already saved, most recent first. */
  recent(): string[][] {
    return this.recentCache.filter((r) => !this.cache.some((s) => same(s.runes, r))).map((r) => [...r]);
  }
}
