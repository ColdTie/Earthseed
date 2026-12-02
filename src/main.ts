import { kj } from './engine';
import { runSampleDuel } from './sample';

const state = runSampleDuel();
const app = document.getElementById('app');
if (app) {
  const list = document.createElement('ol');
  for (const entry of state.log) {
    const li = document.createElement('li');
    li.textContent = entry.text;
    if (entry.actor === null && entry.text.startsWith('Round')) li.className = 'round';
    list.append(li);
  }
  const result = document.createElement('div');
  result.className = 'result';
  result.textContent = state.casters
    .map((c) => `${c.name}: ${kj(c.energy)} / ${kj(c.maxEnergy)}${c.knockedOut ? ` (${c.knockedOut})` : ''}`)
    .join(' · ');
  app.append(list, result);
}
