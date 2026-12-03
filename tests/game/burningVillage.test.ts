import { describe, expect, it } from 'vitest';
import { GameSession } from '../../src/game/session';
import { BURNING_VILLAGE, BURNING_VILLAGE_PREFIGHT } from '../../src/data/scenarios/burningVillage';
import type { CastParams } from '../../src/engine';

/** Play the scenario: the player casts `plan[round]` once that round, otherwise waits. */
function play(plan: Record<number, [string[], CastParams]>): GameSession {
  const s = new GameSession({ setup: BURNING_VILLAGE, prefight: BURNING_VILLAGE_PREFIGHT });
  const done = new Set<number>();
  for (let guard = 0; s.state.phase === 'combat' && guard < 80; guard++) {
    if (!s.isPlayersTurn) {
      s.stepEnemy();
      continue;
    }
    const r = s.state.round;
    const move = plan[r];
    if (move && !done.has(r)) {
      done.add(r);
      expect(s.cast(move[0], move[1])).toEqual({ ok: true });
    }
    if (s.isPlayersTurn) s.pass();
  }
  return s;
}

describe('the burning village', () => {
  it('doing nothing loses the village', () => {
    expect(play({}).state.result?.reason).toBe('failed');
  });
  it('holding river water over the bridge keeps it from catching', () => {
    const s = play({ 1: [['lift', 'water'], { power: 0.45, targetIds: ['river-4'], at: { x: 0.3, y: 0 } }] });
    expect(s.state.result?.reason).toBe('rescued');
  });
  it('a bank of fog blinds the raider', () => {
    const s = play({ 1: [['cool', 'air'], { power: 1, at: { x: 2.8, y: 0.9 } }] });
    expect(s.state.result?.reason).toBe('rescued');
  });
  it('an ice crossing gets them over once the bridge is lost', () => {
    const s = play({ 2: [['cool', 'water'], { power: 0.2, targetIds: ['river-4'] }] });
    expect(s.state.result?.reason).toBe('rescued');
  });
});
