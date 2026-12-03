/**
 * Goals and villagers (spec 8.1): the burning village is won by getting people across,
 * not by damage. Enemies defend their village, stand in the way, vary their moves and flee.
 */
import { describe, expect, it } from 'vitest';
import { BURNING_VILLAGE } from '../../src/data/scenarios';
import { TUNING } from '../../src/data/tuning';
import {
  aiAction, createEncounter, currentActor, distanceToVillagersWay, goalStatus, ignite, planMove, prefightWards, scoreOptions, step, villagerRoute,
  type Action, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));

/** The scenario in combat on the player's turn, enemies warded from their profiles. */
function scenario(mutate?: (s: Encounter) => void): Encounter {
  let s = createEncounter(BURNING_VILLAGE.setup);
  for (const c of s.casters) {
    if (c.profile) for (const a of prefightWards(s, c.id)) s = ok(s, a);
    else for (const w of BURNING_VILLAGE.prefight.filter((x) => x.casterId === c.id)) s = ok(s, { type: 'setWard', ...w });
  }
  s = ok(s, { type: 'beginCombat' });
  while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  s = structuredClone(s);
  mutate?.(s);
  return s;
}
/** Everyone passes until the round ends and it is the player's turn again. */
function passRound(s: Encounter): Encounter {
  if (currentActor(s)?.id === 'player') s = ok(s, { type: 'pass', casterId: 'player' });
  while (s.phase === 'combat' && currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return s;
}
/** Send both enemies far from the villagers' way (the south-west corner of their bank). */
const away = (s: Encounter) => {
  mage(s, 'wild').position = { x: 9, y: -6.5 };
  mage(s, 'add').position = { x: 5, y: -6.5 };
};

describe('the scenario', () => {
  it('has a goal, a clock and villagers, and no sudden death', () => {
    const s = scenario();
    expect(s.goal?.kind).toBe('villagersCross');
    expect(s.roundLimit).toBe(BURNING_VILLAGE.rounds);
    expect(s.villagers).toHaveLength(3);
    expect(s.villagers.every((v) => v.state === 'waiting')).toBe(true);
    expect(goalStatus(s)).toMatchObject({ progress: 0, total: 3, met: false, failed: false });
  });
  it('villagers route over the bridge, or over a frozen strip when the bridge is gone, or nowhere', () => {
    const s = scenario();
    const v = s.villagers[0]!;
    const route = villagerRoute(s, v, (s.goal as { safe: { x: number; y: number } }).safe)!;
    expect(route).toHaveLength(3);
    expect(route[0]!.x).toBeGreaterThan(0);
    expect(route[1]!.x).toBeLessThan(0);
    const burnt = scenario((x) => { obj(x, 'bridge').destroyed = true; });
    expect(villagerRoute(burnt, burnt.villagers[0]!, { x: -7, y: 4 })).toBeNull();
    const iced = scenario((x) => { obj(x, 'bridge').destroyed = true; obj(x, 'river-6').temperature = -5; });
    expect(villagerRoute(iced, iced.villagers[0]!, { x: -7, y: 4 })![0]).toEqual(obj(iced, 'river-6').position);
  });
});

describe('villagers walk when the way is clear', () => {
  it('they cower while an enemy who can see them is close', () => {
    let s = scenario((x) => { mage(x, 'wild').position = { x: 7.5, y: 5 }; });
    s = passRound(s);
    expect(s.villagers.every((v) => v.state === 'waiting')).toBe(true);
    expect(said(s, 'The villagers cower: Wildcaster is in the way')).toBe(true);
  });
  it('fog between them and the enemy lets them slip past', () => {
    let s = scenario((x) => {
      mage(x, 'wild').position = { x: 7.5, y: 5 };
      x.clouds.push({ id: 'fog-1', kind: 'fog', position: { x: 7.5, y: 6 }, radius: 1.0, rounds: 5 });
      mage(x, 'add').position = { x: 5, y: -6.5 };
    });
    s = passRound(s);
    expect(s.villagers.some((v) => v.state === 'crossing')).toBe(true);
  });
  it('with the enemies away they cross the bridge over the rounds and the goal is met', () => {
    let s = scenario(away);
    let rounds = 0;
    while (s.phase === 'combat' && rounds < 12) {
      s = passRound(s);
      rounds += 1;
    }
    expect(s.result).toEqual({ winner: 'player', reason: 'goal' });
    expect(s.villagers.every((v) => v.state === 'safe')).toBe(true);
    expect(said(s, 'reaches safety')).toBe(true);
    expect(said(s, 'the goal is met')).toBe(true);
    expect(rounds).toBeLessThan(BURNING_VILLAGE.rounds);
  });
  it('they will not pass a fire, and the clock runs out on them', () => {
    let s = scenario((x) => { away(x); ignite(x, obj(x, 'bridge'), 'wild'); obj(x, 'bridge').burning = 99; });
    for (let k = 0; k < BURNING_VILLAGE.rounds + 1 && s.phase === 'combat'; k++) s = passRound(s);
    expect(s.result).toEqual({ winner: 'enemy', reason: 'goalFailed' });
    expect(s.villagers.every((v) => v.state !== 'safe')).toBe(true);
    expect(said(s, 'there is no way across') || said(s, 'the fire on the wooden bridge is in the way')).toBe(true);
  });
  it('a villager on a bridge that catches fire is hurt, and too many hurt fails the goal', () => {
    let s = scenario((x) => {
      away(x);
      x.villagers[0]!.position = { x: 0.3, y: 0 };
      x.villagers[0]!.state = 'crossing';
      ignite(x, obj(x, 'bridge'), 'wild');
    });
    s = passRound(s);
    expect(s.villagers[0]!.state).toBe('hurt');
    expect(said(s, 'is caught on the burning bridge')).toBe(true);
    expect(s.phase).toBe('over');
    expect(s.result).toEqual({ winner: 'enemy', reason: 'goalFailed' });
  });
  it('a frozen strip is a way across when the bridge is gone', () => {
    let s = scenario((x) => {
      away(x);
      obj(x, 'bridge').destroyed = true;
      obj(x, 'river-6').temperature = -5;
      for (const v of x.villagers) v.position = { x: 3.5, y: 4.3 };
    });
    s = passRound(s);
    expect(s.villagers.every((v) => v.position.x < 3.5)).toBe(true);
    for (let k = 0; k < 6 && s.phase === 'combat'; k++) s = passRound(s);
    expect(s.result?.reason).toBe('goal');
  });
});

describe('enemies defend their village', () => {
  it('score standing in the villagers\' way, and move toward it', () => {
    const s = scenario();
    expect(distanceToVillagersWay(s, { x: 3.6, y: 0 })).toBeLessThan(1);
    expect(distanceToVillagersWay(s, { x: 9, y: -6.5 })).toBeGreaterThan(5);
    const far = scenario((x) => { mage(x, 'wild').position = { x: 9, y: -6.5 }; });
    let t = far;
    while (currentActor(t)!.id !== 'wild') t = ok(t, { type: 'pass', casterId: currentActor(t)!.id });
    const a = aiAction(t);
    expect(a?.type).toBe('move');
    if (a?.type === 'move') expect(distanceToVillagersWay(t, a.to)).toBeLessThan(distanceToVillagersWay(t, mage(t, 'wild').position));
  });
  it('put out a fire on their own bank rather than attack', () => {
    const s = scenario((x) => { ignite(x, obj(x, 'grass-3'), 'player'); });
    let t = s;
    while (currentActor(t)!.id !== 'wild') t = ok(t, { type: 'pass', casterId: currentActor(t)!.id });
    const best = scoreOptions(t, 'wild').sort((a, b) => b.score - a.score)[0]!;
    expect(best.action.type).toBe('cast');
    if (best.action.type === 'cast') expect(['cool fire', 'push water']).toContain(best.action.runes.join(' '));
    const after = ok(t, best.action);
    expect(obj(after, 'grass-3').burning).toBe(0);
  });
  it('never set fire to their own bank', () => {
    let t = scenario();
    while (currentActor(t)!.id !== 'wild') t = ok(t, { type: 'pass', casterId: currentActor(t)!.id });
    for (const o of scoreOptions(t, 'wild')) {
      if (o.action.type !== 'cast' || o.action.runes.join(' ') !== 'heat wood') continue;
      const id = o.action.params.targetIds?.[0] ?? '';
      if (obj(t, id).position.x > 1) expect(o.score).toBeLessThan(0);
    }
  });
  it('repeating last turn\'s move scores less, so they vary', () => {
    let t = scenario();
    while (currentActor(t)!.id !== 'wild') t = ok(t, { type: 'pass', casterId: currentActor(t)!.id });
    const first = scoreOptions(t, 'wild').sort((a, b) => b.score - a.score)[0]!;
    const again = structuredClone(t);
    again.lastActions['wild'] = first.action;
    const rescored = scoreOptions(again, 'wild').find((o) => JSON.stringify(o.action) === JSON.stringify(first.action))!;
    expect(rescored.score).toBeCloseTo(first.score - TUNING.ai.repeatPenalty);
  });
  it('a nearly spent enemy runs for the edge and leaves the field; the fight ends when all have fled', () => {
    let t = scenario((x) => {
      mage(x, 'wild').energy = mage(x, 'wild').maxEnergy * 0.05;
      mage(x, 'add').energy = mage(x, 'add').maxEnergy * 0.05;
    });
    expect(planMove(t, 'wild').action).toEqual({ type: 'flee', casterId: 'wild' });
    for (let k = 0; k < 30 && t.phase === 'combat'; k++) {
      const actor = currentActor(t)!;
      const a = actor.id === 'player' ? { type: 'pass' as const, casterId: 'player' } : aiAction(t)!;
      t = ok(t, a);
    }
    expect(mage(t, 'wild').knockedOut).toBe('fled');
    expect(said(t, 'Wildcaster flees the field')).toBe(true);
    expect(t.result).toEqual({ winner: 'player', reason: 'fled' });
    expect(said(t, 'as the other side flees')).toBe(true);
  });
});
