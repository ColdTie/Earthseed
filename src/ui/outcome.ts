/**
 * What a previewed spell will do, in a few plain lines: where things land, who is
 * hit, which fires go out or catch, and who pays. Pure: reads the preview and state.
 */
import type { CastPreview } from '../engine/preview';
import type { Encounter, Vec2 } from '../engine/types';
import { bridgeIntact, inRiver, objectName, onBridge } from '../engine/hazards';
import { vael } from '../engine/log';

export interface OutcomeLine {
  text: string;
  tone: 'good' | 'bad' | 'plain';
}

function thingName(state: Encounter, id: string): string {
  const c = state.casters.find((x) => x.id === id);
  if (c) return c.name;
  const o = state.objects.find((x) => x.id === id);
  return o ? objectName(o) : id;
}

/** "on the wooden bridge", "in the river", "on the ground". */
export function placeName(state: Encounter, p: Vec2): string {
  const b = state.river?.bridge;
  if (b && bridgeIntact(state) && onBridge(state, p)) return `on the ${thingName(state, b.id)}`;
  if (inRiver(state, p)) return 'in the river';
  return 'on the ground';
}

export function describeOutcome(preview: CastPreview | null, state: Encounter, casterId: string): OutcomeLine[] {
  if (!preview) return [];
  if (!preview.ok) return [{ text: preview.error, tone: 'bad' }];
  const out: OutcomeLine[] = [];
  for (const l of preview.landings) {
    const what = thingName(state, l.id);
    out.push({ text: `${l.short ? `The ${what} falls short, ` : `The ${what} lands `}${placeName(state, l.to)}${l.short ? ': more power to reach' : ''}`, tone: l.short ? 'bad' : 'plain' });
  }
  for (const l of preview.lifts) {
    const m = preview.moves.find((x) => x.id === l.id);
    const under = m ? state.casters.find((c) => c.id !== casterId && c.knockedOut === null && Math.hypot(c.position.x - m.to.x, c.position.y - m.to.y) < 0.05) : undefined;
    const where = under ? ` over ${under.name}: release it to drop it on them` : m ? ` over ${placeName(state, m.to).replace(/^(on|in) /, '')}` : ' where it lies';
    out.push({ text: `The ${thingName(state, l.id)} rises ${l.height.toFixed(1)} m and hangs${where}`, tone: under ? 'good' : 'plain' });
  }
  for (const c of state.casters) {
    if (c.id === casterId) continue;
    const ward = preview.wardLoss[c.id] ?? 0;
    const body = Math.max(0, c.energy - (preview.energies[c.id] ?? c.energy));
    if (ward <= 0 && body <= 0) continue;
    const parts = [ward > 0 ? `ward takes ${vael(ward)}` : '', body > 0 ? `loses ${vael(body)}` : ''].filter(Boolean).join(', ');
    out.push({ text: `Hits ${c.name}: ${parts}`, tone: 'good' });
  }
  for (const id of preview.plunges) if (id !== casterId) out.push({ text: `${thingName(state, id)} goes into the river`, tone: 'good' });
  for (const k of preview.knockouts) {
    const who = thingName(state, k.id);
    out.push({ text: k.id === casterId ? 'You will collapse' : `${who} ${k.reason === 'offTile' ? 'goes off the edge' : 'collapses'}`, tone: k.id === casterId ? 'bad' : 'good' });
  }
  for (const id of preview.extinguishes) out.push({ text: `Puts out the fire on the ${thingName(state, id)}`, tone: 'good' });
  for (const id of preview.ignites) out.push({ text: `Sets the ${thingName(state, id)} alight`, tone: 'plain' });
  if (preview.clouds > 0) out.push({ text: 'Raises a cloud that blocks sight', tone: 'plain' });
  if (preview.fuel) {
    out.push({ text: `The burning ${thingName(state, preview.fuel.id)} pays ${vael(preview.fuel.amount)} (cools ${preview.fuel.cooled.toFixed(0)} °C)`, tone: 'good' });
  }
  if (preview.price.strain > 1) out.push({ text: `Another spell this turn: ×${preview.price.strain} strain`, tone: 'bad' });
  if (preview.price.fatigue >= 1.05) out.push({ text: `Tired: ×${preview.price.fatigue.toFixed(2)}`, tone: 'bad' });
  const me = state.casters.find((c) => c.id === casterId);
  const share = me && me.maxEnergy > 0 && preview.payNow > 0 ? ` (${Math.round((preview.payNow / me.maxEnergy) * 100)}% of you)` : '';
  out.push({ text: preview.payNow > 0 ? `Costs you ${vael(preview.payNow)}${share}` : 'Costs you nothing', tone: preview.collapses ? 'bad' : 'plain' });
  return out;
}
