import { WARDS } from '../data/wards';
import type { Encounter } from '../engine/types';
import { villagerCounts } from '../engine/villagers';
import { upcomingBeats } from '../engine/crisis';
import { clear, el } from './dom';

const COMPASS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];

/** Where the wind blows toward, in words (tile +y is drawn as south-to-north here). */
function windWords(w: { x: number; y: number }): string {
  if (Math.hypot(w.x, w.y) < 0.05) return 'still';
  const a = Math.atan2(w.y, w.x);
  return `blowing ${COMPASS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]}`;
}

/**
 * The situation, not the score: what you must do, who still needs you, and the
 * enemy's wards as the rules they are (so you can look for the holes).
 */
export class ScenarioPanel {
  readonly root = el('div', { class: 'panel scenario hidden' });

  update(state: Encounter, playerId: string): void {
    const g = state.goal;
    this.root.classList.toggle('hidden', !g);
    if (!g) return;
    clear(this.root);
    const { safe, lost } = villagerCounts(state);
    this.root.append(
      el('div', { class: 'sc-title', text: 'The burning village' }),
      el('div', { class: 'sc-goal', text: `Get ${g.needed} of ${state.villagers.length} villagers across the river by the end of round ${g.rounds}.` }),
      el('div', { class: 'sc-count', text: `${safe} safe · ${lost} lost · wind ${windWords(state.wind)}` }),
    );
    const list = el('div', { class: 'sc-villagers' });
    for (const v of state.villagers) {
      const status = v.status === 'safe' ? 'safe' : v.status === 'lost' ? 'lost' : v.status === 'home' ? 'at home' : v.status === 'waiting' ? `waiting: ${v.note ?? '…'}` : v.note ? `walking (${v.note})` : 'walking';
      list.append(el('div', { class: `sc-villager ${v.status}` }, el('span', { class: 'sc-name', text: v.name }), el('span', { class: 'sc-status', text: status })));
    }
    this.root.append(list);
    // Know before you cast: what the crisis does next.
    const coming = state.phase === 'combat' ? upcomingBeats(state) : [];
    if (coming.length > 0) {
      const box = el('div', { class: 'sc-coming' }, el('div', { class: 'sc-mage', text: 'Coming up' }));
      for (const b of coming) box.append(el('div', { class: `sc-beat${b.round === state.round + 1 ? ' next' : ''}`, text: b.forecast }));
      this.root.append(box);
    }
    for (const c of state.casters) {
      if (c.id === playerId) continue;
      const box = el('div', { class: 'sc-wards' });
      if (c.knockedOut) {
        box.append(el('div', { class: 'sc-mage', text: `${c.name}: ${c.knockedOut === 'fled' ? 'fled' : 'down'}` }));
      } else {
        box.append(el('div', { class: 'sc-mage', text: `${c.name}'s wards` }));
        const standing = c.wards.filter((w) => !w.broken);
        if (standing.length === 0) box.append(el('div', { class: 'sc-rule none', text: 'none' }));
        for (const w of standing) box.append(el('div', { class: `sc-rule ${w.type}`, text: `“${WARDS[w.type].rule}”` }));
      }
      this.root.append(box);
    }
  }
}
