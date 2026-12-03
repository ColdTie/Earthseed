/** Enemy escalation (spec 8.2): mind shields, gem carriers and feints, as caster data. */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { DRIVE_OFF, THE_DUEL } from '../../src/data/scenarios';
import { GameSession } from '../../src/game/session';
import {
  baseGuard, createEncounter, currentActor, guard, prefightWards, scryCost, shownIntent, step, type Action, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;

describe('mind shields', () => {
  it('raise Guard by a share of the base, so scrying costs more and shows less for the same spend', () => {
    const plain = createEncounter(SAMPLE_ENCOUNTER);
    const shielded = createEncounter({ ...SAMPLE_ENCOUNTER, casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.id === 'wild' ? { ...c, mindShield: 0.5 } : c)) });
    expect(baseGuard(mage(shielded, 'wild'))).toBeCloseTo(baseGuard(mage(plain, 'wild')) * 1.5, 6);
    expect(guard(mage(shielded, 'wild'))).toBeCloseTo(guard(mage(plain, 'wild')) * 1.5, 6);
    expect(scryCost(mage(shielded, 'wild'), 1)).toBeCloseTo(scryCost(mage(plain, 'wild'), 1) * 1.5, 6);
  });

  it('the drive-off Wildcaster is shielded and carries a gem', () => {
    const s = new GameSession({ scenario: DRIVE_OFF }).state;
    expect(mage(s, 'wild').mindShield).toBe(0.6);
    expect(mage(s, 'wild').gems.map((g) => g.id)).toEqual(['wild-gem']);
  });
});

describe('gem carriers', () => {
  it('a gem carrier pays its prefight wards from the gem, so wearing them down never drains the mage', () => {
    const setup = { ...SAMPLE_ENCOUNTER, casters: SAMPLE_ENCOUNTER.casters.map((c) => (c.id === 'wild' ? { ...c, gems: [{ id: 'wild-gem', energy: 1_500_000 }] } : c)) };
    let s = createEncounter(setup);
    const wards = prefightWards(s, 'wild');
    expect(wards.length).toBeGreaterThan(0);
    for (const w of wards) expect(w.type === 'setWard' && w.gemId).toBe('wild-gem');
    for (const w of wards) s = ok(s, w);
    expect(mage(s, 'wild').wards.every((w) => w.source.kind === 'gem')).toBe(true);
    // The setup cost still comes from the body (a ward is raised with one's own energy); its upkeep under fire comes from the gem.
    s = ok(s, { type: 'beginCombat' });
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    s = structuredClone(s);
    mage(s, 'player').position = { x: mage(s, 'wild').position.x - 3, y: mage(s, 'wild').position.y };
    const body = mage(s, 'wild').energy;
    const gem = mage(s, 'wild').gems[0]!.energy;
    const pool = mage(s, 'wild').wards.find((w) => w.type === 'solid')!.pool;
    const t = ok(s, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 1, targetIds: ['boulder-1'], aimAt: 'wild' } });
    const after = mage(t, 'wild');
    const poolAfter = after.wards.find((w) => w.type === 'solid')!.pool;
    expect(poolAfter).toBeLessThan(pool);
    if (poolAfter <= 0 || after.wards.find((w) => w.type === 'solid')!.broken) {
      expect(after.gems[0]!.energy).toBeLessThan(gem);
    }
    // Whatever the boulder did, the ward never charged the body.
    expect(after.energy).toBeGreaterThanOrEqual(Math.min(body, body - Math.max(0, pool - poolAfter) * 0) - 1e-6);
  });
});

describe('feints', () => {
  function duelAdventureOnPlayersTurn(): Encounter {
    const s0 = new GameSession({ scenario: THE_DUEL }).state;
    let s = s0;
    while (currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    return s;
  }

  it('a feinting mage commits a real move and a decoy; scrying shows the decoy, a won duel the truth', () => {
    let s = duelAdventureOnPlayersTurn();
    const wild = mage(s, 'wild');
    expect(wild.feints).toBe(true);
    const intent = s.intents.wild!;
    expect(intent.feint).toBeDefined();
    expect(JSON.stringify(intent.feint)).not.toBe(JSON.stringify(intent.action));
    // Unscried: blurred, and what would show is the decoy.
    const blurred = shownIntent(s, 'player', 'wild')!;
    expect(blurred.seen).toBe(false);
    expect(blurred.feint).toBe(true);
    // Scried: clear, still the decoy.
    s = structuredClone(s);
    mage(s, 'player').energy = mage(s, 'player').maxEnergy;
    s = ok(s, { type: 'scry', casterId: 'player', targetId: 'wild', spend: 2_500_000 });
    const scried = shownIntent(s, 'player', 'wild')!;
    expect(scried.seen).toBe(true);
    expect(scried.feint).toBe(true);
    expect(JSON.stringify(scried.action)).toBe(JSON.stringify(intent.feint));
    // A won duel: the truth.
    s = structuredClone(s);
    mage(s, 'player').position = { x: wild.position.x - 1.4, y: wild.position.y };
    s = ok(s, { type: 'duel', casterId: 'player', targetId: 'wild', commit: 1_500_000 });
    expect(s.events.find((e) => e.type === 'duel')?.winner).toBe('player');
    const truth = shownIntent(s, 'player', 'wild')!;
    expect(truth.seen).toBe(true);
    expect(truth.feint).toBe(false);
    expect(JSON.stringify(truth.action)).toBe(JSON.stringify(intent.action));
  });

  it('the mage carries out the real move, never the decoy', () => {
    const session = new GameSession({ scenario: THE_DUEL });
    while (!session.isPlayersTurn && session.state.phase === 'combat') session.stepEnemy();
    const before = session.state;
    const intent = before.intents.wild!;
    if (currentActor(before)!.id === 'player') session.pass();
    // The Wildcaster acts next (or after the hedge mage): his last action is the real intent when it was still possible.
    while (session.state.phase === 'combat' && !session.isPlayersTurn) session.stepEnemy();
    const did = session.state.lastActions.wild;
    expect(did).toBeDefined();
    if (did && intent.feint) expect(JSON.stringify(did)).not.toBe(JSON.stringify(intent.feint));
  });
});
