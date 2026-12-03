import type { HitTag } from './wards';

export type CostModel = 'lift' | 'kinetic' | 'thermal' | 'stop' | 'ward';

interface RuneBase {
  id: string;
  word: string; // English word shown under the glyph
  /** Original stroke glyph: SVG path data in a 24×24 box. */
  glyph: string;
  flavor?: string; // optional spoken word
}

export interface VerbRune extends RuneBase {
  type: 'verb';
  /** How the physics price is computed when the verb acts on a target. */
  costModel: CostModel;
  /** Power slider range (0..1 maps linearly from min to max). */
  power: { min: number; max: number; unit: 'm' | 'm/s' | '°C' | 'J' | 'none' };
  /** +1 adds heat, -1 removes it (thermal only). */
  heatSign?: 1 | -1;
  /** The tag a hit carries when this verb is cast directly on a caster. */
  onCaster: HitTag;
  /** Lift-style spells keep draining while held. */
  sustained?: boolean;
  /** Whether the verb needs a target rune: required, optional, or never takes one. */
  targets: 'required' | 'optional' | 'none';
  /** What the verb does with no target rune: push the air, or make a ward. */
  noTarget?: 'air' | 'ward';
}

export interface TargetRune extends RuneBase {
  type: 'target';
  /** World object kinds (or 'caster') this target word refers to. */
  matches: string[];
}

export interface ModifierRune extends RuneBase {
  type: 'modifier';
  /** spread: pay over turns; wide: everything matching near the target; narrow: a small part of the target. */
  effect: 'spread' | 'wide' | 'narrow';
}

export type RuneDef = VerbRune | TargetRune | ModifierRune;

export const RUNES: RuneDef[] = [
  {
    id: 'lift', type: 'verb', word: 'lift', flavor: 'Vara', glyph: 'M12 21V4 M6 10l6-6 6 6 M8 21h8',
    costModel: 'lift', power: { min: 0.5, max: 6, unit: 'm' }, onCaster: 'body', sustained: true, targets: 'required',
  },
  {
    id: 'push', type: 'verb', word: 'push', flavor: 'Pato', glyph: 'M4 6v12 M4 12h15 M13 6l6 6-6 6',
    costModel: 'kinetic', power: { min: 2, max: 40, unit: 'm/s' }, onCaster: 'body', targets: 'optional', noTarget: 'air',
  },
  {
    id: 'heat', type: 'verb', word: 'heat', flavor: 'Vecta', glyph: 'M12 3l6 9-6 9-6-9z M12 9v7 M9 13l3 3 3-3',
    costModel: 'thermal', power: { min: 1, max: 300, unit: '°C' }, heatSign: 1, onCaster: 'heat', targets: 'required',
  },
  {
    id: 'cool', type: 'verb', word: 'cool', flavor: 'Apso', glyph: 'M12 3v18 M4.5 7.5l15 9 M19.5 7.5l-15 9 M9 4l3 2 3-2',
    costModel: 'thermal', power: { min: 1, max: 60, unit: '°C' }, heatSign: -1, onCaster: 'cold', targets: 'required',
  },
  {
    id: 'stop', type: 'verb', word: 'stop', flavor: 'Hya', glyph: 'M4 12h16 M8 5v14 M16 5v14',
    costModel: 'stop', power: { min: 0, max: 0, unit: 'none' }, onCaster: 'body', sustained: true, targets: 'required',
  },
  {
    id: 'block', type: 'verb', word: 'block', flavor: 'Altu', glyph: 'M12 3l8 4v7l-8 7-8-7V7z M12 7v10',
    costModel: 'ward', power: { min: 100_000, max: 3_000_000, unit: 'J' }, onCaster: 'body', targets: 'none', noTarget: 'ward',
  },
  { id: 'stone', type: 'target', word: 'stone', flavor: 'Calcus', glyph: 'M12 3l7 9-7 9-7-9z M8 12h8', matches: ['stone'] },
  { id: 'water', type: 'target', word: 'water', flavor: 'Laqwa', glyph: 'M3 9l4.5-3 4.5 3 4.5-3 4.5 3 M3 16l4.5-3 4.5 3 4.5-3 4.5 3', matches: ['water'] },
  { id: 'wood', type: 'target', word: 'wood', flavor: 'Silva', glyph: 'M12 21V3 M12 9l-5-4 M12 9l5-4 M12 15l-5-4 M12 15l5-4', matches: ['log', 'tree', 'bridge', 'house'] },
  { id: 'metal', type: 'target', word: 'metal', flavor: 'Ferra', glyph: 'M5 8l7-4 7 4v8l-7 4-7-4z M12 4v16 M5 8l14 8', matches: ['metal'] },
  { id: 'grass', type: 'target', word: 'grass', flavor: 'Herba', glyph: 'M4 20c2-6 3-10 3-14 M9 20c1-5 3-9 6-12 M14 20c0-4 2-7 6-9 M4 20h16', matches: ['grass'] },
  { id: 'air', type: 'target', word: 'air', flavor: 'Aer', glyph: 'M3 8h11a2.5 2.5 0 1 0-2.5-2.5 M3 13h15a2.5 2.5 0 1 1-2.5 2.5 M3 18h8', matches: ['air'] },
  { id: 'fire', type: 'target', word: 'fire', flavor: 'Ignis', glyph: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 2 4 1-2 1-5 1-8', matches: ['burning'] },
  { id: 'slowly', type: 'modifier', word: 'slowly', flavor: 'Ala', glyph: 'M12 3v18 M12 7L7 10 M12 12l5 3 M12 17l-4 3', effect: 'spread' },
  { id: 'wide', type: 'modifier', word: 'wide', flavor: 'Lata', glyph: 'M3 12h18 M7 8l-4 4 4 4 M17 8l4 4-4 4', effect: 'wide' },
  { id: 'narrow', type: 'modifier', word: 'narrow', flavor: 'Acu', glyph: 'M4 4l8 8-8 8 M20 4l-8 8 8 8 M12 2v4 M12 18v4', effect: 'narrow' },
];

export type RuneRegistry = ReadonlyMap<string, RuneDef>;

export function makeRegistry(runes: readonly RuneDef[]): RuneRegistry {
  return new Map(runes.map((r) => [r.id, r]));
}

export const RUNE_REGISTRY = makeRegistry(RUNES);
