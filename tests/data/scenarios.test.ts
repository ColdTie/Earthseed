import { describe, expect, it } from 'vitest';
import { BURNING_VILLAGE, DRIVE_OFF, SCENARIOS, THE_DUEL, scenarioById } from '../../src/data/scenarios';
import { GameSession } from '../../src/game/session';
import { adventureCards, adventureFromSearch, searchForAdventure } from '../../src/ui/adventureSelect';
import { step, currentActor } from '../../src/engine';

describe('adventures', () => {
  it('every adventure has a unique id, a goal, a clock and a card', () => {
    const ids = new Set(SCENARIOS.map((s) => s.id));
    expect(ids.size).toBe(SCENARIOS.length);
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(3);
    for (const s of SCENARIOS) {
      expect(s.rounds).toBeGreaterThan(0);
      expect(s.goal.text.length).toBeGreaterThan(0);
      expect(s.setup.goal).toEqual(s.goal);
      expect(s.setup.rounds).toBe(s.rounds);
    }
    const cards = adventureCards(SCENARIOS).flatMap((c) => c.cards);
    expect(cards.map((c) => c.id).sort()).toEqual(SCENARIOS.map((s) => s.id).sort());
    const village = cards.find((c) => c.id === BURNING_VILLAGE.id)!;
    expect(village.goal).toBe(BURNING_VILLAGE.goal.text);
    expect(village.clock).toBe('10 rounds');
    // Without saved progress every adventure is open (free play).
    expect(cards.every((c) => c.open && !c.won)).toBe(true);
  });

  it('finds an adventure by id and tolerates junk', () => {
    expect(scenarioById('duel')).toBe(THE_DUEL);
    expect(scenarioById('nope')).toBeNull();
    expect(scenarioById(null)).toBeNull();
  });

  it('round-trips the choice through the query string', () => {
    expect(adventureFromSearch('')).toBeNull();
    expect(adventureFromSearch('?foo=1')).toBeNull();
    expect(adventureFromSearch(searchForAdventure('drive-off'))).toBe('drive-off');
    expect(adventureFromSearch('?adventure=%20')).toBeNull();
  });

  it('the drive-off adventure is won the moment the Wildcaster flees', () => {
    const session = new GameSession({ scenario: DRIVE_OFF });
    let s = session.state;
    expect(s.goal).toEqual(DRIVE_OFF.goal);
    expect(s.roundLimit).toBe(12);
    const wild = s.casters.find((c) => c.id === 'wild')!;
    // Walk the Wildcaster to the edge and drain him: his profile flees when nearly spent.
    wild.position = { x: s.tile.width / 2 - 0.8, y: 1 };
    wild.energy = wild.maxEnergy * 0.05;
    for (let guard = 0; guard < 12 && s.phase === 'combat'; guard++) {
      const actor = currentActor(s)!;
      const r = step(s, actor.id === 'wild' ? { type: 'flee', casterId: 'wild' } : { type: 'pass', casterId: actor.id });
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(s.phase).toBe('over');
    expect(s.result).toEqual({ winner: 'player', reason: 'goal' });
  });

  it('the duel is won when both enemy mages are down, and has no villagers', () => {
    const session = new GameSession({ scenario: THE_DUEL });
    let s = session.state;
    expect(s.villagers).toEqual([]);
    for (const c of s.casters) if (c.side === 'enemy') c.knockedOut = 'collapse';
    const actor = currentActor(s)!;
    const r = step(s, { type: 'pass', casterId: actor.id });
    expect(r.ok).toBe(true);
    if (r.ok) s = r.state;
    expect(s.phase).toBe('over');
    expect(s.result?.winner).toBe('player');
  });
});
