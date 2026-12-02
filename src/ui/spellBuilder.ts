import type { RuneRegistry } from '../data/runes';
import { nextAllowed, parseSpell, spellLabel } from '../engine/parser';

/** The spell the player is building. Immutable: every change returns a new builder. */
export class SpellBuilder {
  constructor(
    readonly registry: RuneRegistry,
    readonly runes: readonly string[] = [],
  ) {}

  /** Runes that may come next. */
  get allowed(): string[] {
    return nextAllowed(this.runes, this.registry);
  }

  canAdd(id: string): boolean {
    return this.allowed.includes(id);
  }

  add(id: string): SpellBuilder {
    return this.canAdd(id) ? new SpellBuilder(this.registry, [...this.runes, id]) : this;
  }

  undo(): SpellBuilder {
    return new SpellBuilder(this.registry, this.runes.slice(0, -1));
  }

  clear(): SpellBuilder {
    return new SpellBuilder(this.registry, []);
  }

  load(runes: readonly string[]): SpellBuilder {
    let b = this.clear();
    for (const r of runes) b = b.add(r);
    return b.runes.length === runes.length ? b : this;
  }

  get isEmpty(): boolean {
    return this.runes.length === 0;
  }

  /** A complete spell that parses. */
  get isValid(): boolean {
    return parseSpell(this.runes, this.registry).ok;
  }

  get label(): string {
    const p = parseSpell(this.runes, this.registry);
    return p.ok ? spellLabel(p.spell) : this.runes.map((id) => this.registry.get(id)?.word ?? id).join(' ');
  }

  /** True when the spell uses `block` and needs a ward type. */
  get needsWardType(): boolean {
    return this.runes.some((id) => {
      const r = this.registry.get(id);
      return r?.type === 'verb' && r.noTarget === 'ward';
    });
  }
}
