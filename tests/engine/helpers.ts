import { createCaster, createEncounter, type CasterSetup, type Encounter, type EncounterSetup } from '../../src/engine';

export const STATS = { stores: 5, fitness: 5, mind: 5 };

export function caster(overrides: Partial<CasterSetup> = {}) {
  return createCaster({ id: 'c', name: 'Caster', side: 'player', stats: STATS, position: { x: 0, y: 0 }, ...overrides });
}

export function duel(overrides: Partial<EncounterSetup> = {}): Encounter {
  return createEncounter({
    seed: 7,
    tile: { width: 24, depth: 16 },
    casters: [
      { id: 'p', name: 'P', side: 'player', stats: STATS, position: { x: -5, y: 0 } },
      { id: 'e', name: 'E', side: 'enemy', stats: STATS, position: { x: 5, y: 0 } },
    ],
    objects: [
      { id: 'rock', kind: 'stone', material: 'stone', mass: 10, temperature: 10, position: { x: -3, y: 0 } },
      { id: 'boulder', kind: 'stone', material: 'stone', mass: 500, temperature: 10, position: { x: -4, y: 2 } },
      { id: 'puddle', kind: 'water', material: 'water', mass: 1, temperature: 5, position: { x: -4, y: -1 } },
      { id: 'cup', kind: 'water', material: 'water', mass: 0.2, temperature: 5, position: { x: -5, y: -1 } },
    ],
    ...overrides,
  });
}

/** The duel with a 60 kg water trough: freezing it is a big spell (Quick Recovery territory). */
export function troughDuel(): Encounter {
  return duel({
    objects: [
      { id: 'rock', kind: 'stone', material: 'stone', mass: 10, temperature: 10, position: { x: -3, y: 0 } },
      { id: 'boulder', kind: 'stone', material: 'stone', mass: 500, temperature: 10, position: { x: -4, y: 2 } },
      { id: 'trough', kind: 'water', material: 'water', mass: 60, temperature: 5, position: { x: -4, y: -1 } },
    ],
  });
}

import { currentActor, step, type Action } from '../../src/engine';

export function ok(state: Encounter, action: Action, registry?: Parameters<typeof step>[2]): Encounter {
  const r = step(state, action, registry);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** Begin combat if needed, then let others pass until it is `id`'s turn. */
export function turnOf(state: Encounter, id: string): Encounter {
  let s = state.phase === 'prefight' ? ok(state, { type: 'beginCombat' }) : state;
  for (let i = 0; i < 20; i++) {
    if (s.phase === 'over') return s;
    const a = currentActor(s);
    if (!a) throw new Error('no actor');
    if (a.id === id) return s;
    s = ok(s, { type: 'pass', casterId: a.id });
  }
  throw new Error(`never reached ${id}`);
}

export function find(state: Encounter, id: string) {
  const c = state.casters.find((x) => x.id === id);
  if (!c) throw new Error(id);
  return c;
}
