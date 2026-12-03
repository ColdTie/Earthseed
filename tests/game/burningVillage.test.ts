import { describe, expect, it } from 'vitest';
import { GameSession } from '../../src/game/session';
import { BURNING_VILLAGE, BURNING_VILLAGE_PREFIGHT } from '../../src/data/scenarios/burningVillage';
import { crisisScore, type CastParams, type Encounter } from '../../src/engine';

type Step = { move: { x: number; y: number } } | [string[], CastParams] | ((s: Encounter) => [string[], CastParams]);

/** Play the crisis: each round the player takes the listed steps (as many as they like), then ends the turn. */
function play(plan: Record<number, Step[]>): GameSession {
  const s = new GameSession({ setup: BURNING_VILLAGE, prefight: BURNING_VILLAGE_PREFIGHT });
  const done = new Set<number>();
  for (let guard = 0; s.state.phase === 'combat' && guard < 120; guard++) {
    if (!s.isPlayersTurn) {
      s.stepEnemy();
      continue;
    }
    const r = s.state.round;
    if (!done.has(r)) {
      done.add(r);
      for (const st of plan[r] ?? []) {
        if ('move' in st) expect(s.move(st.move)).toEqual({ ok: true });
        else {
          const [runes, params] = typeof st === 'function' ? st(s.state) : st;
          expect(s.cast(runes, params)).toEqual({ ok: true });
        }
      }
    }
    if (s.isPlayersTurn) s.pass();
  }
  return s;
}

const score = (s: GameSession) => crisisScore(s.state, 'player');
const HOLD_WATER: Step = [['lift', 'water'], { power: 0.45, targetIds: ['river-4'], at: { x: 0.3, y: 0 } }];
const DOOR = { x: 7.3, y: 4.3 };
const COOL_DOOR: Step = (st) => [['cool', 'fire'], {
  power: 0.85,
  targetIds: st.objects.filter((o) => o.burning && !o.destroyed && Math.hypot(o.position.x - DOOR.x, o.position.y - DOOR.y) <= 3.5).map((o) => o.id),
}];

describe('the burning village (a crisis)', () => {
  it('doing nothing loses the village', () => {
    expect(play({}).state.result?.reason).toBe('failed');
  });
  it('holding river water over the bridge saves the three on the road, but not Hanna: one star', () => {
    const s = play({ 1: [HOLD_WATER] });
    expect(s.state.result?.reason).toBe('rescued');
    expect(score(s)).toMatchObject({ saved: 3, total: 4, stars: 1 });
  });
  it('an ice crossing also saves three', () => {
    const s = play({ 2: [[['cool', 'water'], { power: 0.2, targetIds: ['river-4'] }]] });
    expect(s.state.result?.reason).toBe('rescued');
    expect(score(s).saved).toBe(3);
  });
  it('fog alone is no longer enough', () => {
    const s = play({ 1: [[['cool', 'air'], { power: 1, at: { x: 2.8, y: 0.9 } }]] });
    expect(s.state.result?.reason).toBe('failed');
  });
  it('guard the bridge, then walk up and put out the fire at Hanna\'s door: everyone saved, three stars', () => {
    const s = play({
      1: [{ move: { x: -3.2, y: 0.4 } }, HOLD_WATER],
      2: [{ move: { x: -1.6, y: 1.6 } }, COOL_DOOR],
    });
    expect(score(s)).toMatchObject({ saved: 4, total: 4, stars: 3 });
  });
  it('spending freely still saves everyone, but costs the third star', () => {
    const s = play({
      1: [{ move: { x: -3.2, y: 0.4 } }, HOLD_WATER],
      2: [{ move: { x: -1.6, y: 1.6 } }, COOL_DOOR],
      3: [COOL_DOOR],
    });
    expect(score(s)).toMatchObject({ saved: 4, stars: 2 });
  });
});
