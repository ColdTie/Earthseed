import { describe, expect, it } from 'vitest';
import { abel, act, actor, canAct, createFight, type FightState } from '../../src/engine';
import { ROUTES } from '../../src/data/routes';

function playRoute(name: keyof typeof ROUTES): FightState {
  let s = createFight();
  for (const a of ROUTES[name]) {
    if (s.beat === 'won' || s.beat === 'lost') break;
    expect(canAct(s, a), `${name}: ${JSON.stringify(a)} on turn ${s.turn}`).toBe(true);
    s = act(s, a).state;
  }
  return s;
}

describe('ways to win the riverbank', () => {
  it('the river: both soldiers swept away', () => {
    const s = playRoute('river');
    expect(s.beat).toBe('won');
    expect(actor(s, 'sergeant').state).toBe('swept');
    expect(actor(s, 'spearman').state).toBe('swept');
    expect(s.shellOn).toBe(false);
  });

  it('the oak: one slammed into the tree and finished while dazed', () => {
    const s = playRoute('oak');
    expect(s.beat).toBe('won');
    expect(actor(s, 'spearman').state).toBe('out');
    expect(actor(s, 'sergeant').state).toBe('out');
  });

  it('force: both blasted hard enough on open ground to stay down', () => {
    const s = playRoute('force');
    expect(s.beat).toBe('won');
    expect(actor(s, 'sergeant').state).toBe('out');
    expect(actor(s, 'spearman').state).toBe('out');
    expect(s.shellOn).toBe(false);
  });

  it('the branch: the ward kept up the whole fight, at a price', () => {
    const s = playRoute('branch');
    expect(s.beat).toBe('won');
    expect(s.shellOn).toBe(true);
    // Cheaper routes leave Abel stronger than the ward does.
    expect(abel(s).strength).toBeLessThan(abel(playRoute('oak')).strength);
  });

  it('every winning route leaves Abel standing with something left', () => {
    for (const r of ['river', 'oak', 'force', 'branch'] as const) expect(abel(playRoute(r)).strength).toBeGreaterThan(20_000);
  });

  it('doing nothing with the ward up ends in collapse', () => {
    const s = playRoute('collapse');
    expect(s.beat).toBe('lost');
    expect(abel(s).strength).toBe(0);
  });
});
