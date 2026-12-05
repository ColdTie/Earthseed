import type { Actor, Arena, Vec2 } from '../engine/types';
import { TUNING } from './tuning';

/**
 * Mission 3, The Night Camp. Abel and his family sleep in a hollow among old oaks, east of the river.
 * A mage and the young soldier who ran from the riverbank come in along a deer track from the west.
 * Ground plane: x runs east, y runs north. No river on this tile.
 */

/** The camp's fire pit and the bedrolls, for the scenery. Each bedroll lies along `angle` (radians). */
export const NIGHT_CAMP = {
  fire: { x: 4.6, y: 0.5 },
  bedrolls: [
    { id: 'abel', pos: { x: 4.0, y: -1.3 }, angle: -2.2 },
    { id: 'father', pos: { x: 6.3, y: 1.8 }, angle: 0.6 },
    { id: 'mother', pos: { x: 6.7, y: 0.7 }, angle: 0.15 },
    { id: 'sister', pos: { x: 6.0, y: -0.6 }, angle: -0.5 },
  ],
};

export const NIGHT_ARENA: Arena = {
  id: 'night',
  minX: -9,
  maxX: 9,
  minY: -6,
  maxY: 6,
  riverBankY: null,
  trees: [
    { id: 'oakNorth', kind: 'oldOak', pos: { x: -2.2, y: 3.4 }, radius: 0.75 },
    { id: 'oakHollow', kind: 'oldOak', pos: { x: 1.0, y: -2.4 }, radius: 0.8 },
    { id: 'oakCamp', kind: 'oldOak', pos: { x: 3.6, y: 2.9 }, radius: 0.75 },
    { id: 'oakSouth', kind: 'oldOak', pos: { x: -4.4, y: -3.0 }, radius: 0.7 },
    { id: 'birchWest', kind: 'birch', pos: { x: -6.2, y: -1.0 }, radius: 0.25 },
    { id: 'birchCamp', kind: 'birch', pos: { x: 3.4, y: -3.4 }, radius: 0.25 },
    { id: 'pineEast', kind: 'pine', pos: { x: 7.6, y: -3.4 }, radius: 0.35 },
    { id: 'pineNorth', kind: 'pine', pos: { x: 6.6, y: 4.4 }, radius: 0.35 },
  ],
  blockers: [
    { id: 'fire', pos: NIGHT_CAMP.fire, radius: 0.55 },
    ...NIGHT_CAMP.bedrolls.filter((b) => b.id !== 'abel').map((b) => ({ id: `bedroll-${b.id}`, pos: b.pos, radius: 0.75 })),
  ],
  branchPos: null,
};

/** The man who carries the lantern: the young soldier from the riverbank, back with the mage. */
export const NIGHT_LANTERN = 'spearman';

/** The mage the gem holds, mind to mind, once the men reach the fire. */
export const NIGHT_MAGE = 'mage';

/**
 * Where the men stand at the start of each of Abel's turns: stop 0 first, the last stop at the camp.
 * The young soldier leads with the lantern; the mage keeps a few paces behind him.
 */
export const NIGHT_TRACK: Record<'spearman' | 'mage', Vec2[]> = {
  spearman: [
    { x: -7.4, y: 1.1 },
    { x: -4.9, y: 1.4 },
    { x: -2.4, y: 0.9 },
    { x: 0.1, y: 0.6 },
    { x: 2.4, y: 0.7 },
  ],
  mage: [
    { x: -8.7, y: 1.5 },
    { x: -6.4, y: 1.5 },
    { x: -3.9, y: 1.2 },
    { x: -1.4, y: 0.7 },
    { x: 0.9, y: 0.5 },
  ],
};

const sleeper = (id: string, name: string): Actor => {
  const b = NIGHT_CAMP.bedrolls.find((x) => x.id === id)!;
  return {
    id,
    kind: id === 'abel' ? 'abel' : 'family',
    name,
    pos: { ...b.pos },
    facing: b.angle,
    state: 'asleep',
    massKg: id === 'abel' ? 68 : 70,
    strength: id === 'abel' ? TUNING.body.abelMax : 0,
    maxStrength: id === 'abel' ? TUNING.body.abelMax : 0,
    stun: 0,
  };
};

const walker = (id: 'spearman' | 'mage', kind: Actor['kind'], name: string): Actor => {
  const [at, next] = NIGHT_TRACK[id];
  return {
    id,
    kind,
    name,
    pos: { ...at! },
    facing: Math.atan2(next!.y - at!.y, next!.x - at!.x),
    state: 'up',
    massKg: TUNING.soldier.massKg,
    strength: TUNING.soldier.hits,
    maxStrength: TUNING.soldier.hits,
    stun: 0,
  };
};

export function nightActors(): Actor[] {
  return [
    sleeper('abel', 'Abel'),
    walker('spearman', 'soldier', 'the young soldier'),
    walker('mage', 'mage', 'the mage'),
    sleeper('father', 'Father'),
    sleeper('mother', 'Mother'),
    sleeper('sister', 'Mira'),
  ];
}
