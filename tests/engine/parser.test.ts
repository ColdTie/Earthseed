import { describe, expect, it } from 'vitest';
import { RUNE_REGISTRY } from '../../src/data/runes';
import { parseSpell, spellLabel, type GrammarErrorCode } from '../../src/engine';

const parse = (ids: string[]) => parseSpell(ids, RUNE_REGISTRY);
const codes = (ids: string[]): GrammarErrorCode[] => {
  const r = parse(ids);
  return r.ok ? [] : r.errors.map((e) => e.code);
};

describe('parser: valid spells', () => {
  it('verb + target', () => {
    const r = parse(['lift', 'stone']);
    expect(r.ok && r.spell.verbs.map((v) => v.id)).toEqual(['lift']);
    expect(r.ok && r.spell.target?.id).toBe('stone');
  });
  it('stacked verbs keep their order', () => {
    const r = parse(['heat', 'push', 'stone']);
    expect(r.ok && r.spell.verbs.map((v) => v.id)).toEqual(['heat', 'push']);
  });
  it('modifiers after the target', () => {
    const r = parse(['cool', 'water', 'slowly']);
    expect(r.ok && r.spell.modifiers.map((m) => m.id)).toEqual(['slowly']);
    expect(r.ok && spellLabel(r.spell)).toBe('cool water slowly');
  });
  it('verbs that allow no target', () => {
    expect(parse(['push']).ok).toBe(true);
    expect(parse(['block']).ok).toBe(true);
    expect(parse(['push', 'slowly']).ok).toBe(true);
  });
});

describe('parser: grammar errors', () => {
  it('empty spell', () => expect(codes([])).toEqual(['empty']));
  it('unknown rune', () => expect(codes(['lift', 'dragon'])).toContain('unknownRune'));
  it('no verb', () => expect(codes(['slowly'])).toEqual(['noVerb']));
  it('target first', () => expect(codes(['stone', 'lift'])).toContain('targetBeforeVerb'));
  it('verb after the target', () => expect(codes(['lift', 'stone', 'push'])).toEqual(['verbAfterTarget']));
  it('verb after a modifier', () => expect(codes(['push', 'slowly', 'heat'])).toEqual(['verbAfterModifier']));
  it('target after a modifier', () => expect(codes(['push', 'slowly', 'stone'])).toEqual(['targetAfterModifier']));
  it('two targets', () => expect(codes(['lift', 'stone', 'water'])).toEqual(['multipleTargets']));
  it('missing target', () => expect(codes(['heat'])).toEqual(['missingTarget']));
  it('target on a verb that takes none', () => expect(codes(['block', 'stone'])).toEqual(['unexpectedTarget']));
});
