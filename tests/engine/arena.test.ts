/**
 * Hazard arenas (spec 8.2 item 8): standing mist hides ward rules (not the mage), a gale shoves
 * every mage at the start of its turn unless a wind ward answers, dead ground makes some runes fail.
 */
import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import {
  canSee, createEncounter, currentActor, previewCast, readableWards, step, type Action, type ArenaHazards, type Encounter,
} from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const mage = (s: Encounter, id: string) => s.casters.find((c) => c.id === id)!;
const said = (s: Encounter, text: string) => s.log.some((l) => l.text.includes(text));

function fight(arena: ArenaHazards, wards: [string, 'solid' | 'wind' | 'thrown', number][] = [['wild', 'solid', 500_000]]): Encounter {
  let s = createEncounter({ ...SAMPLE_ENCOUNTER, rounds: 10, arena });
  for (const [casterId, wardType, pool] of wards) s = ok(s, { type: 'setWard', casterId, wardType, pool });
  return ok(s, { type: 'beginCombat' });
}
const toPlayer = (s: Encounter) => {
  while (s.phase === 'combat' && currentActor(s)!.id !== 'player') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return structuredClone(s);
};

describe('standing mist', () => {
  const overWild = () => {
    const wild = SAMPLE_ENCOUNTER.casters.find((c) => c.id === 'wild')!.position;
    return { mist: [{ position: { ...wild }, radius: 3 }] };
  };

  it('hides the rules of a mage inside it, but not the mage, and never drifts', () => {
    let s = toPlayer(fight(overWild()));
    expect(s.clouds.some((c) => c.kind === 'mist' && c.standing)).toBe(true);
    expect(canSee(s, mage(s, 'player'), mage(s, 'wild'))).toBe(true);
    expect(readableWards(s, 'player', 'wild')).toEqual({ wards: [], hidden: 1 });
    expect(readableWards(s, 'wild', 'wild').hidden).toBe(0); // a mage knows its own rules
    const at = { ...s.clouds.find((c) => c.kind === 'mist')!.position };
    for (let k = 0; k < 6; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(s.clouds.find((c) => c.kind === 'mist')!.position).toEqual(at);
  });

  it('a rule that answers your hit can be read from then on', () => {
    const s0 = toPlayer(fight(overWild()));
    const rock = s0.objects.find((o) => o.id === 'rock-1')!;
    mage(s0, 'player').position = { x: rock.position.x + 1, y: rock.position.y };
    const s = ok(s0, { type: 'cast', casterId: 'player', runes: ['push', 'stone'], params: { power: 1, targetIds: ['rock-1'], aimAt: 'wild' } });
    expect(readableWards(s, 'player', 'wild').wards.map((w) => w.type)).toEqual(['solid']);
  });

  it('out of the mist, every rule reads as usual', () => {
    const s = toPlayer(fight({ mist: [{ position: { x: 99, y: 99 }, radius: 1 }] }));
    expect(readableWards(s, 'player', 'wild').hidden).toBe(0);
  });
});

describe('the gale', () => {
  it('shoves a mage downwind at the start of its turn; a wind ward answers it', () => {
    const gale = { gale: { dir: { x: 1, y: 0 }, energy: 2_500 } };
    const plain = fight(gale, []);
    expect(plain.wind?.steady).toBe(true);
    const before = toPlayer(plain);
    const x0 = mage(before, 'wild').position.x;
    let s = ok(before, { type: 'pass', casterId: 'player' });
    while (currentActor(s)?.id !== 'wild' && s.phase === 'combat') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(said(s, 'The gale leans on Wildcaster')).toBe(true);
    expect(mage(s, 'wild').position.x).toBeGreaterThan(x0);

    const warded = toPlayer(fight(gale, [['wild', 'wind', 300_000]]));
    const wx = mage(warded, 'wild').position.x;
    let w = ok(warded, { type: 'pass', casterId: 'player' });
    while (currentActor(w)?.id !== 'wild' && w.phase === 'combat') w = ok(w, { type: 'pass', casterId: currentActor(w)!.id });
    expect(said(w, '"No wind moves me" holds')).toBe(true);
    expect(mage(w, 'wild').position.x).toBe(wx);
  });

  it('never drops on its own, and comes back after a spell turns the wind', () => {
    let s = toPlayer(fight({ gale: { dir: { x: 1, y: 0 }, energy: 1 } }, []));
    s = ok(s, { type: 'cast', casterId: 'player', runes: ['push'], params: { power: 0.3, aimPoint: { x: mage(s, 'player').position.x, y: mage(s, 'player').position.y + 3 } } });
    expect(s.wind?.steady).toBeFalsy();
    for (let k = 0; k < 40 && !s.wind?.steady && s.phase === 'combat'; k++) s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
    expect(s.wind?.steady).toBe(true);
    expect(said(s, 'The gale comes back')).toBe(true);
  });
});

describe('dead ground', () => {
  const zoneAt = (s: Encounter, id: string) => ({ deadGround: [{ id: 'iron', position: { ...SAMPLE_ENCOUNTER.casters.find((c) => c.id === id)!.position }, radius: 2, runes: ['heat'], why: 'the old iron drinks it' }] });

  it('a dead rune fails for a caster standing in it; other runes still work', () => {
    const s = toPlayer(fight(zoneAt(createEncounter(SAMPLE_ENCOUNTER), 'player')));
    const heat = previewCast(s, 'player', ['heat', 'metal'], { power: 0.5, targetIds: ['wild-necklace'] });
    expect(heat.ok).toBe(false);
    expect(!heat.ok && heat.error).toContain('the old iron drinks it');
    expect(previewCast(s, 'player', ['cool', 'metal'], { power: 0.5, targetIds: ['wild-necklace'] }).ok).toBe(true);
  });

  it('and on anything standing in it', () => {
    const s = toPlayer(fight(zoneAt(createEncounter(SAMPLE_ENCOUNTER), 'wild')));
    const heat = previewCast(s, 'player', ['heat', 'metal'], { power: 0.5, targetIds: ['wild-necklace'] });
    expect(!heat.ok && heat.error).toContain('will not take hold there');
  });
});
