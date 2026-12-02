import type { Threat } from './wards';

export type CostModel = 'lift' | 'kinetic' | 'thermal' | 'stop' | 'ward';

interface RuneBase {
  id: string;
  word: string; // English word shown under the glyph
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
  /** World object kinds (or 'caster') this target word refers to. */
  matches: string[];
}

export interface ModifierRune extends RuneBase {
  type: 'modifier';
  effect: 'spread';
}

export type RuneDef = VerbRune | TargetRune | ModifierRune;

export const RUNES: RuneDef[] = [
  {
    id: 'lift', type: 'verb', word: 'lift', flavor: 'Vara',
    costModel: 'lift', power: { min: 0.5, max: 6, unit: 'm' }, onCaster: 'body', sustained: true, targets: 'required',
  },
  {
    id: 'push', type: 'verb', word: 'push', flavor: 'Pato',
    costModel: 'kinetic', power: { min: 2, max: 40, unit: 'm/s' }, onCaster: 'body', targets: 'optional', noTarget: 'air',
  },
  {
    id: 'heat', type: 'verb', word: 'heat', flavor: 'Vecta',
    costModel: 'thermal', power: { min: 1, max: 150, unit: '°C' }, heatSign: 1, onCaster: 'elemental', targets: 'required',
  },
  {
    id: 'cool', type: 'verb', word: 'cool', flavor: 'Apso',
    costModel: 'thermal', power: { min: 1, max: 150, unit: '°C' }, heatSign: -1, onCaster: 'elemental', targets: 'required',
  },
  {
    id: 'stop', type: 'verb', word: 'stop', flavor: 'Hya',
    costModel: 'stop', power: { min: 0, max: 0, unit: 'none' }, onCaster: 'body', targets: 'required',
  },
  {
    id: 'block', type: 'verb', word: 'block', flavor: 'Altu',
    costModel: 'ward', power: { min: 1_000, max: 40_000, unit: 'J' }, onCaster: 'body', targets: 'none', noTarget: 'ward',
  },
  { id: 'stone', type: 'target', word: 'stone', flavor: 'Calcus', matches: ['stone'] },
  { id: 'water', type: 'target', word: 'water', flavor: 'Laqwa', matches: ['water'] },
  { id: 'slowly', type: 'modifier', word: 'slowly', flavor: 'Ala', effect: 'spread' },
];

export type RuneRegistry = ReadonlyMap<string, RuneDef>;

export function makeRegistry(runes: readonly RuneDef[]): RuneRegistry {
  return new Map(runes.map((r) => [r.id, r]));
}

export const RUNE_REGISTRY = makeRegistry(RUNES);
