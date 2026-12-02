import { describe, expect, it } from 'vitest';
import { GameSession } from '../../src/game/session';

describe('GameSession', () => {
  it('starts in combat on the player turn with prefight wards set', () => {
    const s = new GameSession();
    expect(s.state.phase).toBe('combat');
    expect(s.isPlayersTurn).toBe(true);
    expect(s.state.casters.every((c) => c.wards.length === 1)).toBe(true);
  });
  it('after a cast, enemies wait and play comes back to the player', () => {
    const s = new GameSession();
    const round = s.state.round;
    expect(s.cast(['lift', 'stone'], { power: 0.2 }).ok).toBe(true);
    expect(s.isPlayersTurn).toBe(true);
    expect(s.state.round).toBe(round + 1);
    expect(s.state.log.some((l) => l.text.includes('Wildcaster waits'))).toBe(true);
  });
  it('an untargeted push aims at the nearest standing enemy', () => {
    const s = new GameSession();
    expect(s.resolveParams(['push'], { power: 0.5 }).aimAt).toBe(s.nearestEnemy());
    expect(s.nearestEnemy()).toBe('add');
    const before = s.state.casters.find((c) => c.id === 'add')!.position.x;
    s.cast(['push'], { power: 1 });
    expect(s.state.casters.find((c) => c.id === 'add')!.position.x).toBeGreaterThan(before);
  });
  it('previews without changing anything', () => {
    const s = new GameSession();
    const snap = JSON.stringify(s.state);
    const pv = s.preview(['push'], { power: 0.5 });
    expect(pv.ok).toBe(true);
    expect(JSON.stringify(s.state)).toBe(snap);
  });
  it('refuses to cast after the fight is over', () => {
    const s = new GameSession();
    for (let k = 0; k < 20 && s.state.phase !== 'over'; k++) s.cast(['push'], { power: 1 });
    expect(s.state.phase).toBe('over');
    expect(s.cast(['push'], { power: 1 })).toEqual({ ok: false, error: 'The fight is over.' });
  });
  it('restart returns to the same starting state', () => {
    const s = new GameSession();
    const start = JSON.stringify(s.state);
    s.cast(['push'], { power: 1 });
    s.restart();
    expect(JSON.stringify(s.state)).toBe(start);
  });
  it('notifies listeners on every change', () => {
    const s = new GameSession();
    let calls = 0;
    const off = s.onChange(() => calls++);
    s.pass();
    s.restart();
    off();
    s.pass();
    expect(calls).toBe(2);
  });
  it('release lets go of a held spell', () => {
    const s = new GameSession();
    s.cast(['lift', 'stone'], { power: 0.2 });
    const held = s.player.sustained[0]!;
    expect(s.release(held.id).ok).toBe(true);
    expect(s.player.sustained).toHaveLength(0);
  });
});
