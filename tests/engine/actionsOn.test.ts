import { describe, expect, it } from 'vitest';
import { BURNING_VILLAGE } from '../../src/data/scenarios/burningVillage';
import { actionsOn, addCloud, createEncounter, currentActor, ignite, previewCast, step, type Encounter } from '../../src/engine';

const fresh = () => createEncounter(BURNING_VILLAGE);
const labels = (s: ReturnType<typeof fresh>, id: string) => actionsOn(s, 'player', id).map((a) => a.label);

describe('object first: what you can do to a thing', () => {
  it('a boulder can be lifted, pushed, heated, cooled and stopped', () => {
    expect(labels(fresh(), 'boulder-1')).toEqual(['lift the boulder', 'push the boulder', 'heat the boulder', 'cool the boulder', 'stop the boulder']);
  });
  it('the bridge is fixed: only heat and cool, until it burns', () => {
    const s = fresh();
    expect(labels(s, 'bridge')).toEqual(['heat the wooden bridge', 'cool the wooden bridge']);
    ignite(s, s.objects.find((o) => o.id === 'bridge')!, 'wild');
    expect(labels(s, 'bridge')).toEqual(expect.arrayContaining(['cool the fire on the wooden bridge', 'stop the fire on the wooden bridge', 'push the fire on the wooden bridge']));
    expect(labels(s, 'bridge')).not.toContain('lift the fire on the wooden bridge');
  });
  it('a mage can be gusted at; yourself, warded', () => {
    const s = fresh();
    expect(actionsOn(s, 'player', 'wild')).toEqual([{ runes: ['push'], aimAt: 'wild', label: 'push the air at Wildcaster' }]);
    expect(actionsOn(s, 'player', 'player')).toEqual([{ runes: ['block'], label: 'block: set a ward on yourself' }]);
  });
  it('nothing out of sight, out of range or unknown', () => {
    const s = fresh();
    const rock = s.objects.find((o) => o.id === 'boulder-1')!;
    addCloud(s, 'fog', rock.position, 1.5, 2);
    expect(actionsOn(s, 'player', 'boulder-1')).toEqual([]);
    expect(actionsOn(s, 'player', 'nope')).toEqual([]);
    const far = fresh();
    far.casters.find((c) => c.id === 'player')!.position = { x: -30, y: 0 };
    expect(actionsOn(far, 'player', 'boulder-1')).toEqual([]);
  });
  it('every offered action is a spell the engine accepts', () => {
    const s = fresh();
    ignite(s, s.objects.find((o) => o.id === 'bridge')!, 'wild');
    for (const id of ['boulder-1', 'rock-1', 'river-4', 'bridge', 'barrel-1']) {
      for (const a of actionsOn(s, 'player', id)) {
        const at = a.runes[0] === 'push' && a.targetId && !a.runes.includes('fire') ? { at: { x: -4, y: 2 } } : {};
        const pv = previewCast(s, 'player', a.runes, { power: 0.3, ...(a.targetId ? { targetIds: [a.targetId] } : {}), ...(a.aimAt ? { aimAt: a.aimAt } : {}), ...at });
        expect(pv.ok ? 'ok' : `${a.label}: ${pv.error}`).toBe('ok');
      }
    }
  });
  it('what you hold can be dropped: from the thing, or from the mage it hangs over', () => {
    let s: Encounter = (step(fresh(), { type: 'beginCombat' }) as { state: Encounter }).state;
    while (currentActor(s)!.id !== 'player') s = (step(s, { type: 'pass', casterId: currentActor(s)!.id }) as { state: Encounter }).state;
    const r = step(s, { type: 'cast', casterId: 'player', runes: ['lift', 'stone'], params: { power: 0.5, targetIds: ['boulder-1'], aimAt: 'wild' } });
    if (!r.ok) throw new Error(r.error);
    // Raised this turn: not yet.
    expect(actionsOn(r.state, 'player', 'boulder-1').some((a) => a.release)).toBe(false);
    const held = r.state;
    held.casters.find((c) => c.id === 'player')!.sustained.forEach((x) => delete x.fresh);
    const hold = held.casters.find((c) => c.id === 'player')!.sustained[0]!;
    expect(actionsOn(held, 'player', 'boulder-1')[0]).toEqual({ runes: [], release: hold.id, label: 'drop the boulder' });
    expect(actionsOn(held, 'player', 'wild')[0]).toEqual({ runes: [], release: hold.id, label: 'drop the boulder on Wildcaster' });
  });
});
