import type { Threat } from './wards';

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
  /** Threat kind when this verb is cast directly on a caster. */
  onCaster: Threat;
  /** Lift-style spells keep draining while held. */
  sustained?: boolean;
  /** Whether the verb needs a target rune: required, optional, or never takes one. */
  targets: 'required' | 'optional' | 'none';
  /** What the verb does with no target rune: push the air, or make a ward. */
  noTarget?: 'air' | 'ward';
}

export interface TargetRune extends RuneBase {
  type: 'target';
  /**
   * World object kinds (or 'caster') this target word refers to. Two special words:
   * 'fire' means anything burning, 'air' means the air at a spot you pick.
   */
  matches: string[];
  /** Verbs that make no sense on this target, with the reason shown to the player. */
  rejects?: Record<string, string>;
}

export interface ModifierRune extends RuneBase {
  type: 'modifier';
  /** spread: pay over turns. wide: reach farther. narrow: one thing only, less waste. fuel: a fire pays. */
  effect: 'spread' | 'wide' | 'narrow' | 'fuel';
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
    costModel: 'thermal', power: { min: 1, max: 300, unit: '°C' }, heatSign: 1, onCaster: 'elemental', targets: 'required',
  },
  {
    id: 'cool', type: 'verb', word: 'cool', flavor: 'Apso', glyph: 'M12 3v18 M4.5 7.5l15 9 M19.5 7.5l-15 9 M9 4l3 2 3-2',
    costModel: 'thermal', power: { min: 1, max: 60, unit: '°C' }, heatSign: -1, onCaster: 'elemental', targets: 'required',
  },
  {
    id: 'stop', type: 'verb', word: 'stop', flavor: 'Hya', glyph: 'M4 12h16 M8 5v14 M16 5v14',
    costModel: 'stop', power: { min: 0, max: 0, unit: 'none' }, onCaster: 'body', targets: 'required',
  },
  {
    id: 'block', type: 'verb', word: 'block', flavor: 'Altu', glyph: 'M12 3l8 4v7l-8 7-8-7V7z M12 7v10',
    costModel: 'ward', power: { min: 1_000, max: 40_000, unit: 'J' }, onCaster: 'body', targets: 'none', noTarget: 'ward',
  },
  { id: 'stone', type: 'target', word: 'stone', flavor: 'Calcus', glyph: 'M12 3l7 9-7 9-7-9z M8 12h8', matches: ['stone'] },
  { id: 'water', type: 'target', word: 'water', flavor: 'Laqwa', glyph: 'M3 9l4.5-3 4.5 3 4.5-3 4.5 3 M3 16l4.5-3 4.5 3 4.5-3 4.5 3', matches: ['water'] },
  { id: 'wood', type: 'target', word: 'wood', flavor: 'Silva', glyph: 'M12 21V3 M12 9l-5-4 M12 9l5-4 M12 15l-5-4 M12 15l5-4', matches: ['log', 'tree', 'bridge'] },
  { id: 'grass', type: 'target', word: 'grass', flavor: 'Herba', glyph: 'M4 20l3-9 M9 20l1-12 M14 20l-1-10 M19 20l-2-8 M3 20h18', matches: ['grass'] },
  { id: 'air', type: 'target', word: 'air', flavor: 'Aera', glyph: 'M3 8h11a3 3 0 1 0-3-3 M3 13h15a3 3 0 1 1-3 3 M3 18h7', matches: ['air'] },
  {
    id: 'fire', type: 'target', word: 'fire', flavor: 'Ignis', glyph: 'M12 21c-4 0-6-3-6-6 0-4 4-6 4-10 2 2 3 4 3 6 1-1 2-2 2-4 2 2 3 5 3 8 0 3-2 6-6 6z', matches: ['fire'],
    rejects: { lift: 'Fire has no weight to lift.' },
  },
  { id: 'slowly', type: 'modifier', word: 'slowly', flavor: 'Ala', glyph: 'M12 3v18 M12 7L7 10 M12 12l5 3 M12 17l-4 3', effect: 'spread' },
  { id: 'wide', type: 'modifier', word: 'wide', flavor: 'Lata', glyph: 'M3 12h18 M3 12l4-4 M3 12l4 4 M21 12l-4-4 M21 12l-4 4', effect: 'wide' },
  { id: 'narrow', type: 'modifier', word: 'narrow', flavor: 'Arta', glyph: 'M12 3v18 M8 7l4 5 4-5 M8 17l4-5 4 5', effect: 'narrow' },
  { id: 'fuel', type: 'modifier', word: 'fuel', flavor: 'Ignara', glyph: 'M9 20c-3 0-4-2-4-4 0-3 3-4 3-7 1.5 1.5 2 3 2 4.5 M15 6h6 M18 3l3 3-3 3 M14 14h7 M18 11l3 3-3 3', effect: 'fuel' },
];

export type RuneRegistry = ReadonlyMap<string, RuneDef>;

export function makeRegistry(runes: readonly RuneDef[]): RuneRegistry {
  return new Map(runes.map((r) => [r.id, r]));
}

export const RUNE_REGISTRY = makeRegistry(RUNES);
