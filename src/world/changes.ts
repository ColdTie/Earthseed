/**
 * What changed in the world between two engine states, for animation.
 * Pure: reads both states, decides nothing about the rules.
 */
import type { Encounter, Vec2 } from '../engine/types';

export type WorldChange =
  | { type: 'throw'; id: string; from: Vec2; to: Vec2 }
  | { type: 'fling'; id: string; speed: number }
  | { type: 'lift'; id: string; height: number }
  | { type: 'drop'; id: string }
  | { type: 'slide'; id: string; from: Vec2; to: Vec2; plunged: boolean; walked: boolean }
  | { type: 'topple'; id: string; base: Vec2; to: Vec2 }
  | { type: 'ignite'; id: string }
  | { type: 'extinguish'; id: string }
  | { type: 'destroy'; id: string }
  | { type: 'freeze'; id: string }
  | { type: 'thaw'; id: string }
  | { type: 'wardHit'; casterId: string; wardId: string }
  | { type: 'wardBreak'; casterId: string; wardId: string }
  | { type: 'heat'; id: string; temperature: number };

const moved = (a: Vec2, b: Vec2) => a.x !== b.x || a.y !== b.y;

export function diffWorld(prev: Encounter, next: Encounter): WorldChange[] {
  const out: WorldChange[] = [];
  for (const o of next.objects) {
    const p = prev.objects.find((x) => x.id === o.id);
    if (!p) continue;
    if (o.wornBy) {
      if (o.temperature !== p.temperature) out.push({ type: 'heat', id: o.id, temperature: o.temperature });
      continue;
    }
    if (p.kind === 'tree' && o.kind === 'log') out.push({ type: 'topple', id: o.id, base: { ...p.position }, to: { ...o.position } });
    else if (moved(p.position, o.position)) out.push({ type: 'throw', id: o.id, from: { ...p.position }, to: { ...o.position } });
    if (o.speed > p.speed) out.push({ type: 'fling', id: o.id, speed: o.speed });
    if (o.height > p.height) out.push({ type: 'lift', id: o.id, height: o.height });
    if (p.height > 0 && o.height === 0) out.push({ type: 'drop', id: o.id });
    if (!p.burning && o.burning) out.push({ type: 'ignite', id: o.id });
    if (p.burning && !o.burning && !o.destroyed) out.push({ type: 'extinguish', id: o.id });
    if (!p.destroyed && o.destroyed) out.push({ type: 'destroy', id: o.id });
    if (o.kind === 'water') {
      if (p.temperature >= 0 && o.temperature < 0) out.push({ type: 'freeze', id: o.id });
      if (p.temperature < 0 && o.temperature >= 0) out.push({ type: 'thaw', id: o.id });
    }
  }
  for (const c of next.casters) {
    const p = prev.casters.find((x) => x.id === c.id);
    if (!p) continue;
    if (moved(p.position, c.position)) {
      const fresh = next.log.slice(prev.log.length).map((l) => l.text);
      const walked = fresh.some((t) => t.startsWith(`${c.name} moves `));
      out.push({ type: 'slide', id: c.id, from: { ...p.position }, to: { ...c.position }, plunged: c.soakedTurns > p.soakedTurns, walked });
    }
    for (const w of c.wards) {
      const pw = p.wards.find((x) => x.id === w.id);
      if (!pw) continue;
      if (!pw.broken && w.broken) out.push({ type: 'wardBreak', casterId: c.id, wardId: w.id });
      else if (w.pool < pw.pool) out.push({ type: 'wardHit', casterId: c.id, wardId: w.id });
    }
  }
  return out;
}
