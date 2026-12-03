import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/data/tuning';
import { BURNING_VILLAGE } from '../../src/data/scenarios/burningVillage';
import { coolDown, createEncounter, crisisScore, currentActor, runBeats, step, upcomingBeats, type Action, type Encounter } from '../../src/engine';

function ok(s: Encounter, a: Action): Encounter {
  const r = step(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const start = () => ok(createEncounter(BURNING_VILLAGE), { type: 'beginCombat' });
function endRound(s: Encounter): Encounter {
  const r = s.round;
  while (s.round === r && s.phase === 'combat') s = ok(s, { type: 'pass', casterId: currentActor(s)!.id });
  return s;
}

describe('crisis beats', () => {
  it('happen at the start of their round, in the log', () => {
    let s = start();
    const hanna = () => s.villagers.find((v) => v.name === 'Hanna')!;
    expect(hanna().status).toBe('home');
    s = endRound(s);
    expect(s.round).toBe(2);
    expect(s.log.some((l) => l.round === 2 && l.text.startsWith('Fire reaches the east house'))).toBe(true);
    expect(hanna().status).toBe('waiting');
    expect(s.objects.some((o) => o.id === 'log-2' && o.burning)).toBe(true);
  });
  it('the wind swings when the beat says', () => {
    let s = start();
    while (s.round < 4) s = endRound(s);
    expect(s.wind).toEqual(TUNING.village.windLater);
  });
  it('a home villager neither walks nor counts as rescued', () => {
    let s = start();
    const hanna = s.villagers.find((v) => v.name === 'Hanna')!;
    const at = { ...hanna.position };
    s.beats = [];
    s = endRound(s);
    const after = s.villagers.find((v) => v.name === 'Hanna')!;
    expect(after.position).toEqual(at);
    expect(after.status).toBe('home');
  });
  it('a beat with nothing to do changes nothing (no effects, not its round)', () => {
    const s = start();
    const before = structuredClone(s.objects);
    s.beats = [{ round: 9, text: 'Later.', forecast: 'Later.', effects: [{ kind: 'ignite', at: { x: 0, y: 0 }, radius: 50 }] }];
    runBeats(s);
    expect(s.objects).toEqual(before);
  });
});

describe('forecast', () => {
  it('shows the next beats, soonest first, and drops them once they have happened', () => {
    let s = start();
    expect(upcomingBeats(s).map((b) => b.round)).toEqual([2, 3]);
    s = endRound(s);
    expect(upcomingBeats(s).map((b) => b.round)).toEqual([3, 4]);
    s = endRound(s);
    s = endRound(s);
    expect(upcomingBeats(s)).toEqual([]);
  });
});

describe('score', () => {
  it('no stars without the goal; one for the goal, one for everyone, one for strength left', () => {
    const s = start();
    const me = s.casters.find((c) => c.id === 'player')!;
    const save = (n: number) => s.villagers.forEach((v, k) => { v.status = k < n ? 'safe' : 'lost'; });
    save(2);
    expect(crisisScore(s, 'player').stars).toBe(0);
    save(3);
    expect(crisisScore(s, 'player').stars).toBe(1);
    save(4);
    me.energy = me.maxEnergy * (TUNING.crisis.strengthStar - 0.01);
    expect(crisisScore(s, 'player')).toMatchObject({ saved: 4, total: 4, stars: 2 });
    me.energy = me.maxEnergy * TUNING.crisis.strengthStar;
    expect(crisisScore(s, 'player').stars).toBe(3);
  });
});

describe('hot things cool', () => {
  it('close half the gap to the air each round; fires and water are left alone', () => {
    const s = start();
    const rock = s.objects.find((o) => o.id === 'boulder-1')!;
    const ice = s.objects.find((o) => o.id === 'river-4')!;
    const log = s.objects.find((o) => o.id === 'log-2')!;
    rock.temperature = 212;
    ice.temperature = -5;
    log.burning = 2;
    log.temperature = 300;
    coolDown(s);
    expect(rock.temperature).toBeCloseTo(TUNING.reactions.airTemp + (212 - TUNING.reactions.airTemp) * (1 - TUNING.reactions.coolShare));
    expect(ice.temperature).toBe(-5);
    expect(log.temperature).toBe(300);
  });
});
