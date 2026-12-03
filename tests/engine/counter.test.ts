/**
 * Counter casters (spec 8.2): a held reaction that unravels the next spell aimed at its holder,
 * if its stake covers the spell's physics. One spell springs it, either way; it lapses when the
 * holder's next turn begins. Strikes are not spells, and spells not aimed at the holder pass by.
 */
import { describe, expect, it } from 'vitest';
import { THE_HOLLOWED, SCENARIOS } from '../../src/data/scenarios';
import { campaignOrder } from '../../src/data/campaign';
import { ENEMY_PROFILES } from '../../src/data/enemies';
import { GameSession } from '../../src/game/session';
import { scoreOptions, currentActor, previewCast, step, type Action, type Encounter } from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const obj = (s: Encounter, id: string) => s.objects.find((o) => o.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));
const until = (s: Encounter, id: string) => {
  while (s.phase === 'combat' && currentActor(s)!.id !== id) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return structuredClone(s);
};

/** The player's turn in the Hollowed's adventure, a rock at hand and the Hollowed holding `pool`. */
function holding(pool: number): Encounter {
  const s = until(new GameSession({ scenario: THE_HOLLOWED }).state, 'player');
  const rock = obj(s, 'rock-1');
  mage(s, 'player').position = { x: rock.position.x + 1, y: rock.position.y };
  mage(s, 'hollowed').counter = { pool };
  return s;
}
const throwRock = (power = 1): Action => ({ type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power, targetIds: ['rock-1'], aimAt: 'hollowed' } });

describe('holding a counter', () => {
  it('is the turn’s action, shows in the log, and lapses when the holder’s next turn begins', () => {
    let s = until(new GameSession({ scenario: THE_HOLLOWED }).state, 'hollowed');
    s = ok(s, { type: 'counter', casterId: 'hollowed', pool: 500_000 });
    expect(mage(s, 'hollowed').counter?.pool).toBe(500_000);
    expect(said(s, 'holding a counter')).toBe(true);
    expect(currentActor(s)!.id).not.toBe('hollowed');
    s = until(s, 'hollowed');
    expect(mage(s, 'hollowed').counter).toBeUndefined();
    expect(said(s, 'lets the counter go')).toBe(true);
  });

  it('needs a stake and the holder’s own turn', () => {
    const s = until(new GameSession({ scenario: THE_HOLLOWED }).state, 'hollowed');
    expect(step(s, { type: 'counter', casterId: 'hollowed', pool: 0 }).ok).toBe(false);
    expect(step(s, { type: 'counter', casterId: 'player', pool: 100_000 }).ok).toBe(false);
  });
});

describe('springing a counter', () => {
  it('a thrown rock unravels: the caster pays, the holder pays the physics, nothing lands', () => {
    const s0 = holding(1_000_000);
    const s = ok(s0, throwRock());
    expect(s.events.some((e) => e.type === 'counter' && e.by === 'hollowed' && e.cancelled)).toBe(true);
    expect(s.events.some((e) => e.type === 'hit' && e.id === 'hollowed')).toBe(false);
    expect(obj(s, 'rock-1').position).toEqual(obj(s0, 'rock-1').position);
    expect(mage(s, 'player').energy).toBeLessThan(mage(s0, 'player').energy);
    const ev = s.events.find((e) => e.type === 'counter');
    const paid = ev?.type === 'counter' ? ev.spent : 0;
    expect(paid).toBeGreaterThan(0);
    expect(paid).toBeLessThan(1_000_000); // the physics of one rock, not the whole stake
    expect(said(s, 'unravels mid-flight')).toBe(true);
  });

  it('a spell stronger than the stake breaks the counter and goes on', () => {
    const s0 = holding(1_000);
    const s = ok(s0, throwRock());
    expect(s.events.some((e) => e.type === 'counter' && !e.cancelled)).toBe(true);
    expect(s.events.some((e) => e.type === 'hit' && e.id === 'hollowed')).toBe(true);
    expect(mage(s, 'hollowed').counter).toBeUndefined();
    expect(said(s, 'the counter breaks')).toBe(true);
  });

  it('one spell springs it: the next one gets through (baiting)', () => {
    let s = ok(holding(1_000_000), throwRock(0.2));
    expect(s.events.some((e) => e.type === 'counter' && e.cancelled)).toBe(true);
    s = structuredClone(s);
    s = until(s, 'player');
    const rock = obj(s, 'rock-1');
    mage(s, 'player').position = { x: rock.position.x + 1, y: rock.position.y };
    s = ok(s, throwRock());
    expect(s.events.some((e) => e.type === 'counter')).toBe(false);
  });

  it('heat on the worn chain counts as aimed at its wearer', () => {
    const s = ok(holding(1_000_000), { type: 'cast', casterId: 'player', runes: ['heat', 'metal'], params: { power: 0.5, targetIds: ['hollowed-chain'] } });
    expect(s.events.some((e) => e.type === 'counter' && e.cancelled)).toBe(true);
  });

  it('a spell not aimed at the holder passes by, and a strike is not a spell', () => {
    const s0 = holding(1_000_000);
    const away = ok(s0, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 0.5, targetIds: ['rock-1'], aimAt: 'add' } });
    expect(away.events.some((e) => e.type === 'counter')).toBe(false);
    const close = structuredClone(s0);
    const h = mage(close, 'hollowed');
    mage(close, 'player').position = { x: h.position.x - 1.2, y: h.position.y };
    const struck = ok(close, { type: 'strike', casterId: 'player', targetId: 'hollowed' });
    expect(struck.events.some((e) => e.type === 'counter')).toBe(false);
  });
});

describe('the preview', () => {
  it('names the counter and whether it would hold', () => {
    const strong = previewCast(holding(1_000_000), 'player', ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'hollowed' });
    expect(strong.ok && strong.counter).toEqual({ id: 'hollowed', cancelled: true });
    const weak = previewCast(holding(1_000), 'player', ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'hollowed' });
    expect(weak.ok && weak.counter).toEqual({ id: 'hollowed', cancelled: false });
    const none = previewCast(holding(1_000_000), 'player', ['push', 'stone'], { power: 1, targetIds: ['rock-1'], aimAt: 'add' });
    expect(none.ok && none.counter).toBeNull();
  });
});

describe('the Hollowed', () => {
  it('is a counter caster with solid and wind rules, and the fifth chapter of the campaign', () => {
    expect(ENEMY_PROFILES.hollowed!.templates).toContain('counter');
    const s = new GameSession({ scenario: THE_HOLLOWED }).state;
    expect(mage(s, 'hollowed').wards.map((w) => w.type).sort()).toEqual(['solid', 'wind']);
    expect(SCENARIOS.at(-1)!.id).toBe('hollowed');
    expect(campaignOrder().at(-1)!.id).toBe('hollowed');
  });

  it('holds a counter while its foe has energy to throw, but not twice running', () => {
    const s = until(new GameSession({ scenario: THE_HOLLOWED }).state, 'hollowed');
    const best = (st: Encounter) => scoreOptions(st, 'hollowed').sort((a, b) => b.score - a.score)[0]!.action;
    const first = best(s);
    expect(first.type).toBe('counter');
    const again = structuredClone(s);
    again.lastActions.hollowed = first;
    expect(best(again).type).not.toBe('counter');
  });
});
