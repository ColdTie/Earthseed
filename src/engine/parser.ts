import type { RuneRegistry } from '../data/runes';
import type { ModifierRune, TargetRune, VerbRune } from './types';

export interface ParsedSpell {
  verbs: VerbRune[];
  target: TargetRune | null;
  modifiers: ModifierRune[];
}

export type GrammarErrorCode =
  | 'empty'
  | 'unknownRune'
  | 'noVerb'
  | 'targetBeforeVerb'
  | 'verbAfterTarget'
  | 'verbAfterModifier'
  | 'targetAfterModifier'
  | 'multipleTargets'
  | 'missingTarget'
  | 'unexpectedTarget';

export interface GrammarError {
  code: GrammarErrorCode;
  index: number; // position in the rune list, -1 for whole-spell errors
  rune?: string;
}

export type ParseResult = { ok: true; spell: ParsedSpell } | { ok: false; errors: GrammarError[] };

/**
 * Grammar: [verb] [verb...] [target] [modifier...]
 * Verbs first, then at most one target, then modifiers.
 */
export function parseSpell(runeIds: readonly string[], registry: RuneRegistry): ParseResult {
  const errors: GrammarError[] = [];
  if (runeIds.length === 0) return { ok: false, errors: [{ code: 'empty', index: -1 }] };

  const verbs: VerbRune[] = [];
  const modifiers: ModifierRune[] = [];
  let target: TargetRune | null = null;
  let stage: 'verbs' | 'target' | 'modifiers' = 'verbs';

  runeIds.forEach((id, index) => {
    const rune = registry.get(id);
    if (!rune) {
      errors.push({ code: 'unknownRune', index, rune: id });
      return;
    }
    switch (rune.type) {
      case 'verb':
        if (stage === 'target') errors.push({ code: 'verbAfterTarget', index, rune: id });
        else if (stage === 'modifiers') errors.push({ code: 'verbAfterModifier', index, rune: id });
        else verbs.push(rune);
        break;
      case 'target':
        if (verbs.length === 0 && stage === 'verbs') {
          errors.push({ code: 'targetBeforeVerb', index, rune: id });
        } else if (stage === 'modifiers') {
          errors.push({ code: 'targetAfterModifier', index, rune: id });
        } else if (target) {
          errors.push({ code: 'multipleTargets', index, rune: id });
        } else {
          target = rune;
          stage = 'target';
        }
        break;
      case 'modifier':
        stage = 'modifiers';
        modifiers.push(rune);
        break;
    }
  });

  if (verbs.length === 0 && !errors.some((e) => e.code === 'targetBeforeVerb')) {
    errors.push({ code: 'noVerb', index: -1 });
  }

  if (errors.length === 0) {
    if (target) {
      const v = verbs.find((verb) => verb.targets === 'none');
      if (v) errors.push({ code: 'unexpectedTarget', index: -1, rune: v.id });
    } else {
      const v = verbs.find((verb) => verb.targets === 'required');
      if (v) errors.push({ code: 'missingTarget', index: -1, rune: v.id });
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, spell: { verbs, target, modifiers } };
}

export function spellLabel(spell: ParsedSpell): string {
  return [...spell.verbs.map((v) => v.word), spell.target?.word, ...spell.modifiers.map((m) => m.word)]
    .filter(Boolean)
    .join(' ');
}

/**
 * Runes that may legally come next after `runeIds`, such that the spell can
 * still be completed. Returns [] if the prefix itself is already broken.
 */
export function nextAllowed(runeIds: readonly string[], registry: RuneRegistry): string[] {
  const seq = runeIds.map((id) => registry.get(id));
  if (seq.some((r) => !r)) return [];
  const verbs = seq.filter((r): r is VerbRune => r?.type === 'verb');
  const targetIdx = seq.findIndex((r) => r?.type === 'target');
  const modIdx = seq.findIndex((r) => r?.type === 'modifier');
  const hasTarget = targetIdx >= 0;
  const inModifiers = modIdx >= 0;

  // The prefix must itself follow the grammar order.
  const order = seq.map((r) => (r!.type === 'verb' ? 0 : r!.type === 'target' ? 1 : 2));
  for (let i = 1; i < order.length; i++) if (order[i]! < order[i - 1]!) return [];
  if (seq.filter((r) => r?.type === 'target').length > 1) return [];
  if (seq.length > 0 && verbs.length === 0) return [];

  const needsTarget = verbs.some((v) => v.targets === 'required');
  const refusesTarget = verbs.some((v) => v.targets === 'none');
  if (needsTarget && refusesTarget) return [];
  if (hasTarget && refusesTarget) return [];
  if (inModifiers && !hasTarget && needsTarget) return [];

  const out: string[] = [];
  for (const rune of registry.values()) {
    switch (rune.type) {
      case 'verb': {
        if (hasTarget || inModifiers) break;
        if (rune.targets === 'required' && refusesTarget) break;
        if (rune.targets === 'none' && needsTarget) break;
        out.push(rune.id);
        break;
      }
      case 'target':
        if (verbs.length > 0 && !hasTarget && !inModifiers && !refusesTarget) out.push(rune.id);
        break;
      case 'modifier':
        if (verbs.length > 0 && (hasTarget || !needsTarget)) out.push(rune.id);
        break;
    }
  }
  return out;
}
