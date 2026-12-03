import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { TUNING } from '../../src/data/tuning';
import {
  aiAction, canWalk, createEncounter, currentActor, moveReach, planPosition, prefightWards, reachableSamples, step,
  type Action, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
function turnOf(id: string, mutate?: (s: Encounter) => void): Encounter {
  let s = createEncounter(SAMPLE_ENCOUNTER);
  if (id !== 'player') for (const c of s.casters) for (const a of prefightWards(s, c.id)) s = ok(s, a);
  s = ok(s, { type: 'beginCombat' });
  for (let k = 0; k < 6 && currentActor(s)!.id !== id; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  if (mutate) {
    s = structuredClone(s);
    mutate(s);
    s.turnStart = { casterId: id, position: { ...s.casters.find((c) => c.id === id)!.position } };
  }
  return s;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const at = (s: Encounter, id: string, x: number, y: number) => { mage(s, id).position = { x, y }; };
const walk = (s: Encounter, to: { x: number; y: number }) => canWalk(s, mage(s, 'player'), to);

describe('walking', () => {
  it('within reach is fine; beyond it is refused', () => {
    const s = turnOf('player');
    const p = mage(s, 'player').position;
    expect(walk(s, { x: p.x, y: p.y + 2.9 }).ok).toBe(true);
    expect(walk(s, { x: p.x, y: p.y + 3.2 })).toEqual({ ok: false, reason: 'too far this turn' });
  });
  it('off the tile, into the river and through a house are refused', () => {
    expect(walk(turnOf('player', (s) => at(s, 'player', -10.5, 0)), { x: -12.5, y: 0 }).ok).toBe(false);
    const r = walk(turnOf('player', (s) => at(s, 'player', -3, -3)), { x: -0.5, y: -3 });
    expect(r.ok === false && r.reason).toContain('river');
    const h = walk(turnOf('player', (s) => at(s, 'player', -9.2, -2.2)), { x: -9.2, y: -4.8 });
    expect(h.ok === false && h.reason).toContain('house');
  });
  it('a boulder blocks; a small rock does not', () => {
    const b = walk(turnOf('player', (s) => at(s, 'player', -4.4, 3)), { x: -1.6, y: 3 });
    expect(b.ok === false && b.reason).toContain('boulder');
    expect(walk(turnOf('player', (s) => at(s, 'player', -5.5, -1)), { x: -2.6, y: -1 }).ok).toBe(true);
  });
  it('another mage blocks', () => {
    const r = walk(turnOf('player', (s) => at(s, 'add', -6, 1.5)), { x: -6, y: 2.5 });
    expect(r.ok === false && r.reason).toContain('Hedge mage');
  });
  it('the bridge carries you over the river until it burns', () => {
    const s = turnOf('player', (x) => at(x, 'player', -1.9, 0));
    expect(walk(s, { x: 1.0, y: 0 }).ok).toBe(true);
    const burned = structuredClone(s);
    burned.objects.find((o) => o.id === 'bridge')!.destroyed = true;
    expect(walk(burned, { x: 1.0, y: 0 }).ok).toBe(false);
  });
  it("you can't stop on ice", () => {
    const s = turnOf('player', (x) => { x.objects.find((o) => o.id === 'puddle-1')!.temperature = -4; });
    const r = walk(s, { x: -5, y: 2 });
    expect(r.ok === false && r.reason).toContain('ice');
  });
  it('Soaked mages reach half as far', () => {
    const s = turnOf('player', (x) => { mage(x, 'player').soakedTurns = 1; });
    expect(moveReach(mage(s, 'player'))).toBeCloseTo(TUNING.movement.reach * TUNING.movement.soakedShare);
  });
  it('reachable samples are all walkable', () => {
    const s = turnOf('player');
    for (const p of reachableSamples(s, mage(s, 'player'))) expect(walk(s, p).ok).toBe(true);
  });
});

describe('the move action', () => {
  it('does not end the turn, and worn items come along', () => {
    const s = ok(turnOf('player'), { type: 'move', casterId: 'player', to: { x: -6, y: 2.5 } });
    expect(currentActor(s)!.id).toBe('player');
    expect(mage(s, 'player').position).toEqual({ x: -6, y: 2.5 });
    expect(s.objects.find((o) => o.id === 'player-bracelet')!.position).toEqual({ x: -6, y: 2.5 });
  });
  it('moves are measured from where the turn began, so they can be undone', () => {
    let s = ok(turnOf('player'), { type: 'move', casterId: 'player', to: { x: -6, y: 2.8 } });
    expect(step(s, { type: 'move', casterId: 'player', to: { x: -6, y: 5.5 } }).ok).toBe(false);
    s = ok(s, { type: 'move', casterId: 'player', to: { x: -6, y: 0 } });
    expect(mage(s, 'player').position).toEqual({ x: -6, y: 0 });
  });
  it("can't move after acting or on someone else's turn", () => {
    const s = ok(turnOf('player'), { type: 'pass', casterId: 'player' });
    expect(step(s, { type: 'move', casterId: 'player', to: { x: -6, y: 1 } }).ok).toBe(false);
  });
});

describe('AI movement', () => {
  it('steps back from the edge when standing on it', () => {
    const s = turnOf('wild', (x) => at(x, 'wild', 11.2, -1));
    const spot = planPosition(s, 'wild');
    expect(spot).not.toBeNull();
    expect(Math.abs(spot!.x)).toBeLessThan(11.2);
  });
  it('never picks a blocked spot, and then carries out its intent', () => {
    let s = turnOf('wild', (x) => at(x, 'wild', 11.2, -1));
    const a = aiAction(s)!;
    expect(a.type).toBe('move');
    s = ok(s, a);
    const b = aiAction(s)!;
    expect(b.type).not.toBe('move');
    expect(step(s, b).ok).toBe(true);
  });
  it('a timid mage keeps its distance; an aggressive one closes in', () => {
    const p = { x: -6, y: 0 };
    const d = (q: { x: number; y: number }) => Math.hypot(q.x - p.x, q.y - p.y);
    const timid = planPosition(turnOf('add', (x) => at(x, 'add', 4, -2)), 'add');
    expect(timid).not.toBeNull();
    expect(d(timid!)).toBeGreaterThan(d({ x: 4, y: -2 }));
    const bold = planPosition(turnOf('wild', (x) => at(x, 'wild', 9.5, -2)), 'wild');
    expect(bold).not.toBeNull();
    expect(d(bold!)).toBeLessThan(d({ x: 9.5, y: -2 }));
  });


});
