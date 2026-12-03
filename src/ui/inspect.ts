/**
 * A short card for whatever the mouse is over while no spell is being built:
 * what it is and the state that matters for magic. Pure: reads the state only.
 * Enemy energy and ward strength stay hidden (that is what scrying is for).
 */
import { MATERIALS } from '../data/materials';
import { isDrained } from '../engine/energy';
import { isBurning } from '../engine/fire';
import { isFrozen, objectName } from '../engine/hazards';
import { vael } from '../engine/log';
import type { Encounter } from '../engine/types';

const WARD_WORDS: Record<string, string> = { object: 'object', elemental: 'heat', body: 'body' };

function temp(t: number): string {
  return `${t < 0 ? '−' : ''}${Math.abs(t).toFixed(0)} °C`;
}

export function describeThing(state: Encounter, id: string, viewerId: string): string | null {
  const c = state.casters.find((x) => x.id === id);
  if (c) {
    const parts = [c.name];
    if (c.knockedOut) parts.push('knocked out');
    else if (c.id === viewerId) parts.push(`${vael(c.energy)} of ${vael(c.maxEnergy)}`);
    const wards = c.wards.filter((w) => !w.broken).map((w) => WARD_WORDS[w.type] ?? w.type);
    if (wards.length > 0) parts.push(`wards: ${wards.join(', ')}`);
    if (!c.knockedOut && c.id !== viewerId && isDrained(c)) parts.push('drained, mind open');
    if (c.soakedTurns > 0) parts.push('soaked');
    return parts.join(' · ');
  }
  const o = state.objects.find((x) => x.id === id);
  if (!o || o.wornBy) return null;
  const name = isFrozen(o) ? (o.river ? 'river ice' : `frozen ${objectName(o)}`) : objectName(o);
  if (o.destroyed) return `${name} · burnt away`;
  const parts = [name];
  if (isBurning(o)) parts.push(`burning, ${temp(o.temperature)}`);
  else {
    parts.push(temp(o.temperature));
    const ignite = MATERIALS[o.material]?.ignitionPoint;
    if (ignite !== undefined && o.temperature >= ignite * 0.5) parts.push(`catches at ${temp(ignite)}`);
  }
  if (o.height > 0) parts.push(`held ${o.height.toFixed(1)} m up`);
  if (o.fixed) parts.push("can't be moved");
  else if (o.mass >= 1 && !o.river && o.kind !== 'grass') parts.push(`${o.mass >= 1000 ? `${(o.mass / 1000).toFixed(1)} t` : `${o.mass.toFixed(0)} kg`}`);
  return parts.join(' · ');
}
