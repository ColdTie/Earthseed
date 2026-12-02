import { describe, expect, it } from 'vitest';
import { SAMPLE_ENCOUNTER } from '../../src/data/casters';
import { createEncounter, type Encounter } from '../../src/engine';
import { diffWorld } from '../../src/world/changes';

const base = (): Encounter => createEncounter(SAMPLE_ENCOUNTER);
const types = (a: Encounter, b: Encounter) => diffWorld(a, b).map((c) => `${c.type}:${'id' in c ? c.id : c.casterId}`);

describe('diffWorld', () => {
  it('no change, no events', () => {
    const a = base();
    expect(diffWorld(a, structuredClone(a))).toEqual([]);
  });
  it('spots throws, flings, lifts and drops', () => {
    const a = base();
    const b = structuredClone(a);
    b.objects.find((o) => o.id === 'rock-1')!.position = { x: 7, y: 1 };
    b.objects.find((o) => o.id === 'rock-2')!.speed = 20;
    b.objects.find((o) => o.id === 'boulder-1')!.height = 2;
    expect(types(a, b)).toContain('throw:rock-1');
    expect(types(a, b)).toContain('fling:rock-2');
    expect(types(a, b)).toContain('lift:boulder-1');
    const c = structuredClone(b);
    c.objects.find((o) => o.id === 'boulder-1')!.height = 0;
    expect(types(b, c)).toEqual(['drop:boulder-1']);
  });
  it('spots slides, and marks dunks', () => {
    const a = base();
    const b = structuredClone(a);
    const add = b.casters.find((c) => c.id === 'add')!;
    add.position = { x: 1, y: -3 };
    add.soakedTurns = 1;
    const slide = diffWorld(a, b).find((c) => c.type === 'slide');
    expect(slide).toMatchObject({ id: 'add', plunged: true });
  });
  it('a tree turning into a log is a topple, not a throw', () => {
    const a = base();
    const b = structuredClone(a);
    const t = b.objects.find((o) => o.id === 'tree-1')!;
    t.kind = 'log';
    t.position = { x: t.position.x + 1, y: t.position.y };
    expect(types(a, b)).toEqual(['topple:tree-1']);
  });
  it('spots fire, burning away, freezing and thawing', () => {
    const a = base();
    const b = structuredClone(a);
    b.objects.find((o) => o.id === 'bridge')!.burning = 3;
    b.objects.find((o) => o.id === 'puddle-2')!.temperature = -3;
    expect(types(a, b)).toEqual(expect.arrayContaining(['ignite:bridge', 'freeze:puddle-2']));
    const c = structuredClone(b);
    c.objects.find((o) => o.id === 'bridge')!.destroyed = true;
    c.objects.find((o) => o.id === 'puddle-2')!.temperature = 2;
    expect(types(b, c)).toEqual(expect.arrayContaining(['destroy:bridge', 'thaw:puddle-2']));
  });
  it('worn items report heat, never movement', () => {
    const a = base();
    const b = structuredClone(a);
    const torc = b.objects.find((o) => o.id === 'wild-necklace')!;
    torc.position = { x: 9, y: 9 };
    torc.temperature = 300;
    expect(diffWorld(a, b)).toEqual([{ type: 'heat', id: 'wild-necklace', temperature: 300 }]);
  });
  it('ward hits and breaks', () => {
    const a = base();
    a.casters[0]!.wards.push({ id: 'w1', type: 'object', pool: 1000, source: { kind: 'caster' }, broken: false });
    const b = structuredClone(a);
    b.casters[0]!.wards[0]!.pool = 400;
    expect(diffWorld(a, b)).toEqual([{ type: 'wardHit', casterId: 'player', wardId: 'w1' }]);
    const c = structuredClone(b);
    c.casters[0]!.wards[0]!.broken = true;
    expect(diffWorld(b, c)).toEqual([{ type: 'wardBreak', casterId: 'player', wardId: 'w1' }]);
  });
});
