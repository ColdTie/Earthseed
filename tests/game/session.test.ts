import { describe, expect, it } from 'vitest';
import { GameSession } from '../../src/game/session';
import { currentActor } from '../../src/engine';

describe('GameSession', () => {
  it('starts in combat with wards set: the player from the script, enemies from their AI', () => {
    const s = new GameSession();
    expect(s.state.phase).toBe('combat');
    expect(s.isPlayersTurn).toBe(true);
    expect(s.state.casters.find((c) => c.id === 'wild')!.wards.map((w) => w.type)).toEqual(['solid', 'elemental']);
    expect(s.player.wards.map((w) => w.type)).toEqual(['solid', 'wind']);
  });
  it('a cast hands the turn to the enemies; stepEnemy plays exactly one of them', () => {
    const s = new GameSession();
    expect(s.cast(['lift', 'stone'], { power: 0.2, targetIds: ['rock-1'] }).ok).toBe(true);
    expect(s.enemyToAct).toBe(true);
    const first = currentActor(s.state)!;
    const logLen = s.state.log.length;
    expect(s.stepEnemy()).toBe(true);
    // One step: either it walked (same mage, new spot) or it acted (next mage).
    const now = currentActor(s.state)!;
    const walked = now.id === first.id && (now.position.x !== first.position.x || now.position.y !== first.position.y);
    expect(walked || now.id !== first.id).toBe(true);
    expect(s.state.log.length).toBeGreaterThan(logLen);
  });
  it('runEnemies brings play back to the player', () => {
    const s = new GameSession();
    s.pass();
    s.runEnemies();
    expect(s.isPlayersTurn || s.state.phase === 'over').toBe(true);
    expect(s.stepEnemy()).toBe(false);
  });
  it('an untargeted push needs an aim, and the aim reaches the engine', () => {
    const s = new GameSession();
    expect(s.cast(['push'], { power: 1 })).toEqual({ ok: false, error: 'Pushing the air needs somewhere to aim.' });
    const before = s.state.casters.find((c) => c.id === 'wild')!.position.x;
    expect(s.cast(['push'], { power: 1, aimAt: 'wild' }).ok).toBe(true);
    expect(s.state.casters.find((c) => c.id === 'wild')!.position.x).toBeGreaterThan(before);
  });
  it('scrying keeps the turn', () => {
    const s = new GameSession();
    expect(s.scry('wild', 10_000).ok).toBe(true);
    expect(s.isPlayersTurn).toBe(true);
    expect(s.scry('add', 10_000).ok).toBe(false);
  });
  it('previews without changing anything', () => {
    const s = new GameSession();
    const snap = JSON.stringify(s.state);
    expect(s.preview(['push'], { power: 0.5, aimAt: 'add' }).ok).toBe(true);
    expect(JSON.stringify(s.state)).toBe(snap);
  });
  it('a whole fight against the AI ends, and plays the same for the same seed', () => {
    const play = () => {
      const s = new GameSession();
      for (let k = 0; k < 200 && s.state.phase === 'combat'; k++) {
        if (s.isPlayersTurn) {
          const foe = s.state.casters.find((c) => c.side === 'enemy' && !c.knockedOut)!.id;
          if (!s.cast(['push'], { power: 0.8, aimAt: foe }).ok) s.pass();
        } else s.stepEnemy();
      }
      return s.state;
    };
    const a = play();
    expect(a.phase).toBe('over');
    expect(play().log).toEqual(a.log);
    expect({ result: a.result, log: a.log.map((l) => l.text) }).toMatchSnapshot();
  });
  it('refuses to act after the fight is over, and restarts to the same start', () => {
    const s = new GameSession();
    const start = JSON.stringify(s.state);
    for (let k = 0; k < 200 && s.state.phase === 'combat'; k++) {
      if (s.isPlayersTurn) {
        const foe = s.state.casters.find((c) => c.side === 'enemy' && !c.knockedOut)!.id;
        if (!s.cast(['push'], { power: 1, aimAt: foe }).ok) s.pass();
      } else s.stepEnemy();
    }
    expect(s.cast(['push'], { power: 1, aimAt: 'wild' })).toEqual({ ok: false, error: 'The fight is over.' });
    s.restart();
    expect(JSON.stringify(s.state)).toBe(start);
  });
  it('release lets go of a held spell', () => {
    const s = new GameSession();
    s.cast(['lift', 'stone'], { power: 0.2, targetIds: ['rock-1'] });
    s.runEnemies();
    const held = s.player.sustained[0]!;
    expect(s.release(held.id).ok).toBe(true);
    expect(s.player.sustained).toHaveLength(0);
  });
});
