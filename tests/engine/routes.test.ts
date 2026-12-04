import { describe, expect, it } from 'vitest';
import { abel, act, actor, canAct, createFight, type FightState } from '../../src/engine';
import { ROUTES } from '../../src/data/routes';
import { RIVERBANK_RUNNER } from '../../src/data/riverbank';

function playRoute(name: keyof typeof ROUTES): FightState {
  let s = createFight();
  for (const a of ROUTES[name]) {
    if (s.beat === 'won' || s.beat === 'lost') break;
    expect(canAct(s, a), `${name}: ${JSON.stringify(a)} on turn ${s.turn}`).toBe(true);
    s = act(s, a).state;
  }
  return s;
}

const WINS = ['river', 'oak', 'force', 'branch'] as const;

describe('ways to win the riverbank', () => {
  it('in every win the young soldier has got away', () => {
    for (const r of WINS) expect(actor(playRoute(r), RIVERBANK_RUNNER.id).state, r).toBe('fled');
  });

  it('every route ends where it is meant to, with no steps left over', () => {
    for (const r of [...WINS, 'collapse'] as const) {
      let s = createFight();
      const steps = ROUTES[r];
      let used = 0;
      while (used < steps.length && s.beat !== 'won' && s.beat !== 'lost') s = act(s, steps[used++]!).state;
      expect(used, r).toBe(steps.length);
    }
  });

  it('the river: the sergeant swept away', () => {
    const s = playRoute('river');
    expect(s.beat).toBe('won');
    expect(actor(s, 'sergeant').state).toBe('swept');
    expect(s.shellOn).toBe(false);
  });

  it('the oak: slammed into the tree and finished while dazed', () => {
    const s = playRoute('oak');
    expect(s.beat).toBe('won');
    expect(actor(s, 'sergeant').state).toBe('out');
    expect(s.shellOn).toBe(false);
  });

  it('force: one blast hard enough that he stays down', () => {
    const s = playRoute('force');
    expect(s.beat).toBe('won');
    expect(actor(s, 'sergeant').state).toBe('out');
    expect(s.shellOn).toBe(false);
  });

  it('the branch: the ward kept up the whole fight, at the highest price', () => {
    const s = playRoute('branch');
    expect(s.beat).toBe('won');
    expect(actor(s, 'sergeant').state).toBe('out');
    expect(s.shellOn).toBe(true);
    // Every other way leaves Abel stronger than the ward does.
    for (const r of ['river', 'oak', 'force'] as const) expect(abel(s).strength, r).toBeLessThan(abel(playRoute(r)).strength);
  });

  it('every winning route leaves Abel standing with something left', () => {
    for (const r of WINS) expect(abel(playRoute(r)).strength, r).toBeGreaterThan(20_000);
  });

  it('doing nothing with the ward up ends in collapse', () => {
    const s = playRoute('collapse');
    expect(s.beat).toBe('lost');
    expect(abel(s).strength).toBe(0);
  });
});
