import type { ScenarioDef } from '../data/scenarios';
import type { Encounter } from '../engine/types';
import { goalStatus } from '../engine/goals';
import { clear, el } from './dom';

/** The scenario's goal, its progress and the rounds left (spec 10). */
export class GoalPanel {
  readonly root = el('div', { class: 'panel goal-panel' });
  private readonly title = el('div', { class: 'goal-title' });
  private readonly goal = el('div', { class: 'goal-text' });
  private readonly progress = el('div', { class: 'goal-progress' });
  private readonly pips = el('div', { class: 'goal-pips' });
  private readonly clock = el('div', { class: 'goal-clock' });
  private readonly brief = el('div', { class: 'goal-brief' });

  constructor(scenario: ScenarioDef | null) {
    this.title.textContent = scenario?.title ?? 'Duel';
    this.brief.textContent = scenario?.brief ?? '';
    this.root.append(this.title, this.goal, this.pips, this.progress, this.clock, this.brief);
    this.root.title = scenario?.brief ?? '';
  }

  update(state: Encounter): void {
    const g = goalStatus(state);
    const left = Math.max(0, state.roundLimit - state.round + (state.phase === 'over' ? 0 : 1));
    if (!g) {
      this.goal.textContent = 'Win the duel';
      this.progress.textContent = 'Knock out or outlast the enemy mages.';
      clear(this.pips);
    } else {
      this.goal.textContent = g.text;
      this.progress.textContent = g.met ? 'Done!' : g.failed ? 'Failed.' : g.detail;
      clear(this.pips);
      for (let k = 0; k < g.total; k++) this.pips.append(el('span', { class: `goal-pip${k < g.progress ? ' done' : ''}` }));
    }
    this.clock.textContent = state.phase === 'over' ? `Ended in round ${state.round}` : left === 1 ? 'Last round' : `${left} rounds left`;
    this.clock.classList.toggle('urgent', state.phase !== 'over' && left <= 2);
    this.root.classList.toggle('met', !!g?.met);
    this.root.classList.toggle('failed', !!g?.failed);
  }
}
