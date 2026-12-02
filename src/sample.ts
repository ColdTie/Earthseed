import { SAMPLE_ENCOUNTER, SAMPLE_SCRIPT } from './data/casters';
import { createEncounter, currentActor, step, type Action, type CastParams, type Encounter } from './engine';

type Move = { runes: string[]; params: CastParams };

/** Each caster's scripted moves, used in order. When a list runs out the caster waits. */
const MOVES: Record<string, Move[]> = {
  player: [
    { runes: ['push', 'stone'], params: { power: 0.6, targetIds: ['rock-1'], aimAt: 'wild' } },
    { runes: ['push'], params: { power: 1, aimAt: 'wild' } },
    { runes: ['push'], params: { power: 1, aimAt: 'wild' } },
    { runes: ['push'], params: { power: 1, aimAt: 'add' } },
    { runes: ['push'], params: { power: 1, aimAt: 'add' } },
  ],
  wild: [
    { runes: ['push', 'stone'], params: { power: 0.7, targetIds: ['rock-2'], aimAt: 'player' } },
    { runes: ['lift', 'stone'], params: { power: 0.1, targetIds: ['boulder-1'] } },
  ],
  add: [{ runes: ['push'], params: { power: 0.6, aimAt: 'player' } }],
};

/** Play the sample duel with its fixed seed. Deterministic. */
export function runSampleDuel(maxSteps = 60): Encounter {
  let state = createEncounter(SAMPLE_ENCOUNTER);
  const apply = (a: Action): void => {
    const r = step(state, a);
    if (!r.ok) throw new Error(r.error);
    state = r.state;
  };
  for (const w of SAMPLE_SCRIPT.prefight) apply({ type: 'setWard', ...w });
  apply({ type: 'beginCombat' });

  const used: Record<string, number> = {};
  for (let i = 0; i < maxSteps && state.phase === 'combat'; i++) {
    const actor = currentActor(state);
    if (!actor) break;
    const n = used[actor.id] ?? 0;
    const move = MOVES[actor.id]?.[n];
    used[actor.id] = n + 1;
    apply(move ? { type: 'cast', casterId: actor.id, runes: move.runes, params: move.params } : { type: 'pass', casterId: actor.id });
  }
  return state;
}
