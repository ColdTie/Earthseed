import { TUNING } from '../data/tuning';
import type { RuneDef } from '../data/runes';

export interface RuneSlot {
  id: string;
  type: RuneDef['type'];
  angle: number; // radians, 0 = up, clockwise
  x: number;
  y: number;
  /** Disc scale (1 on an uncrowded ring; the ring shrinks its runes as it fills). */
  scale: number;
}

export const RING_SIZE = 400;
const CENTER = RING_SIZE / 2;
const TYPE_ORDER: RuneDef['type'][] = ['verb', 'target', 'modifier'];

/**
 * Place runes on the ring: verbs, then targets, then modifiers, each group in its own arc.
 * A growing ring (spec 8.3): as runes unlock, the ring widens to `ringMaxRadius`, then the
 * discs shrink so neighbours never overlap.
 */
export function layoutRing(runes: readonly RuneDef[], radius: number = TUNING.ui.ringRadius): RuneSlot[] {
  const U = TUNING.ui;
  const groups = TYPE_ORDER.map((t) => runes.filter((r) => r.type === t)).filter((g) => g.length > 0);
  const gap = (U.groupGapDeg * Math.PI) / 180;
  const usable = Math.PI * 2 - gap * groups.length;
  const step = usable / Math.max(1, runes.length);
  // The chord between neighbours must hold two disc radii and a little air.
  const need = U.runeRadius * 2 + U.runePad;
  const chordAt = (r: number) => 2 * r * Math.sin(step / 2);
  let r = radius;
  if (chordAt(r) < need) r = Math.min(U.ringMaxRadius, need / (2 * Math.sin(step / 2)));
  const scale = Math.max(U.runeMinScale, Math.min(1, chordAt(r) / need));
  // Centre the verb arc on the top-left so the first runes sit near the top.
  let angle = -((groups[0]?.length ?? 0) * step) / 2 + step / 2;
  const slots: RuneSlot[] = [];
  for (const group of groups) {
    for (const rune of group) {
      slots.push({ id: rune.id, type: rune.type, angle, x: CENTER + r * Math.sin(angle), y: CENTER - r * Math.cos(angle), scale });
      angle += step;
    }
    angle += gap;
  }
  return slots;
}

/** Sigil points: the centre, then each chosen rune's slot in order. Same spell, same shape. */
export function sigilPoints(sequence: readonly string[], slots: readonly RuneSlot[]): { x: number; y: number }[] {
  const pts = [{ x: CENTER, y: CENTER }];
  for (const id of sequence) {
    const s = slots.find((x) => x.id === id);
    if (s) pts.push({ x: s.x, y: s.y });
  }
  return pts;
}

/** SVG path for a sigil, optionally scaled into a box of `size`. */
export function sigilPath(points: readonly { x: number; y: number }[], size = RING_SIZE): string {
  const k = size / RING_SIZE;
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${(p.x * k).toFixed(1)} ${(p.y * k).toFixed(1)}`).join(' ');
}
