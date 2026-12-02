import { describe, expect, it } from 'vitest';
import { runSampleDuel } from '../../src/sample';

describe('sample duel', () => {
  it('plays out the same way every time for its seed', () => {
    const a = runSampleDuel();
    const b = runSampleDuel();
    expect(a).toEqual(b);
  });
  it('matches the recorded outcome (update only on purpose)', () => {
    const s = runSampleDuel();
    expect({
      result: s.result,
      round: s.round,
      casters: s.casters.map((c) => ({ id: c.id, energy: Math.round(c.energy), knockedOut: c.knockedOut })),
      log: s.log.map((l) => l.text),
    }).toMatchSnapshot();
  });
});
