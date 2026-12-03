/**
 * "The burning village": the first prototype of the new direction.
 *
 * A crisis. A Wildcaster raider has set the meadows of a river village alight. Three
 * villagers are fleeing west toward the bridge, and Hanna is still at home in the east
 * house. It gets worse on a schedule, announced a round ahead: fire at Hanna's door
 * (round 2), sparks on the west meadow (round 3), the wind swinging toward the bridge
 * (round 4). Get 3 of 4 across by the end of round 7; all 4 with strength to spare
 * earns three stars. The raider burns the bridge and lights the grass; his wards are
 * rules, and rules have holes.
 */
import type { ArenaDef, PropDef } from '../arenas/types';
import type { EncounterSetup } from '../../engine/turns';
import type { Beat } from '../../engine/crisis';
import { TUNING } from '../tuning';
import { VILLAGE } from '../arenas/village';
import { MATERIALS } from '../materials';
import { arenaObjects, arenaObstacles, arenaRiver, isInChannel, isInHouse, isOnPath, isOnTile, propRadius, riverCenterX } from '../../world/layout';

const V = TUNING.village;
const GRASS_IGNITION = MATERIALS.grass!.ignitionPoint!;

/** Where the fire starts: the far corners of the east meadow. */
const FIRE_STARTS = [
  { x: 10.8, y: 6.6 },
  { x: 10.8, y: -6.4 },
];
const FIRE_START_RADIUS = 1.7; // m: patches this close to a start point are already burning

/** Dry grass on both banks, on a grid, kept off the path, the river, houses, props and start points. */
function grassPatches(base: ArenaDef): PropDef[] {
  const s = V.grassSpacing;
  const out: PropDef[] = [];
  const keepClear = [
    ...base.props.map((p) => ({ p: p.position, r: propRadius(p) + 0.5 })),
    ...base.trees.map((t) => ({ p: t.position, r: 0.8 })),
    ...Object.values(STARTS).map((p) => ({ p, r: 1.2 })),
    ...VILLAGERS.map((v) => ({ p: v.position, r: 1.0 })),
  ];
  let n = 0;
  for (let x = -base.tile.width / 2 + s * 0.6; x < base.tile.width / 2; x += s) {
    for (let y = -base.tile.depth / 2 + s * 0.55; y < base.tile.depth / 2; y += s) {
      const p = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
      if (!isOnTile(base, p, 0.7)) continue;
      if (isInChannel(base, p, 0.7)) continue;
      if (isOnPath(base, p, V.grassClear - base.path.width / 2)) continue;
      if (base.houses.some((h) => isInHouse(h, p, 0.4))) continue;
      if (keepClear.some((k) => Math.hypot(k.p.x - p.x, k.p.y - p.y) < k.r)) continue;
      n++;
      out.push({
        id: `grass-${n}`, name: 'dry grass', kind: 'grass', material: 'grass', mass: V.grassMass, temperature: 14,
        position: p, shape: 'grass', size: s * 0.48,
      });
    }
  }
  return out;
}

/** The river as strips you can freeze, boil, lift or throw (but not under the bridge). */
function riverStrips(base: ArenaDef): PropDef[] {
  const out: PropDef[] = [];
  const top = base.tile.depth / 2;
  const L = V.riverStripLength;
  let n = 0;
  for (let y = -top + L * 0.6; y < top - L * 0.4; y += L) {
    if (Math.abs(y - base.bridge.center.y) < base.bridge.width / 2 + L * 0.5) continue;
    n++;
    const yy = Math.round(y * 100) / 100;
    out.push({
      id: `river-${n}`, name: 'river', kind: 'water', material: 'water', mass: V.riverStripMass, thermalMass: V.riverIceMass,
      temperature: 8, position: { x: Math.round(riverCenterX(base, yy) * 100) / 100, y: yy }, shape: 'riverStrip',
      size: base.river.width / 2 + base.river.bankSlope * 0.5,
    });
  }
  return out;
}

const STARTS = {
  player: { x: -6, y: 0.4 },
  wild: { x: 6.2, y: 1.9 },
};

const VILLAGERS = [
  { id: 'villager-1', name: 'Old Bram', position: { x: 8.6, y: 2.6 } },
  { id: 'villager-2', name: 'Ilse', position: { x: 9.4, y: -2.5 } },
  { id: 'villager-3', name: 'Little Tam', position: { x: 11.0, y: 0.2 } },
  // Still at home in the east house; the fire reaches her door in round 2.
  { id: 'villager-4', name: 'Hanna', position: { x: 7.3, y: 4.3 }, home: true },
];

/** Hanna's door, the west meadow and the wind: what goes wrong, and when. */
const HANNA_DOOR = { x: 7.3, y: 4.3 };
const WEST_MEADOW = { x: -4.6, y: 3.6 };
const BEATS: Beat[] = [
  {
    round: 2,
    text: 'Fire reaches the east house. Hanna runs out, but the grass at her door is burning.',
    forecast: "Round 2: the fire reaches Hanna's door (east house). She will need a way out.",
    effects: [{ kind: 'flee', villagerId: 'villager-4' }, { kind: 'ignite', at: HANNA_DOOR, radius: V.doorFireRadius }],
  },
  {
    round: 3,
    text: 'Sparks leap the river: the west meadow catches.',
    forecast: 'Round 3: sparks leap the river onto the west meadow, where the villagers are heading.',
    effects: [{ kind: 'ignite', at: WEST_MEADOW, radius: V.sparkRadius }],
  },
  {
    round: 4,
    text: 'The wind swings east, toward the bridge.',
    forecast: 'Round 4: the wind swings east and leans every fire toward the bridge.',
    effects: [{ kind: 'wind', to: V.windLater }],
  },
];

const BASE: ArenaDef = { ...VILLAGE, starts: { ...STARTS } };

/** The village arena with its meadows and river strips. */
export const BURNING_VILLAGE_ARENA: ArenaDef = {
  ...BASE,
  id: 'burning-village',
  name: 'The burning village',
  props: [...VILLAGE.props, ...grassPatches(BASE), ...riverStrips(BASE)],
};

function startsBurning(p: { x: number; y: number }): boolean {
  return FIRE_STARTS.some((f) => Math.hypot(f.x - p.x, f.y - p.y) <= FIRE_START_RADIUS);
}

export const BURNING_VILLAGE: EncounterSetup = {
  seed: 2026,
  lethal: false,
  tile: { width: BURNING_VILLAGE_ARENA.tile.width, depth: BURNING_VILLAGE_ARENA.tile.depth },
  casters: [
    {
      id: 'player', name: 'Wren', side: 'player', stats: { stores: 6, fitness: 5, mind: 6 }, position: STARTS.player,
      sword: true, maxEnergy: V.playerEnergy,
    },
    { id: 'wild', name: 'Wildcaster', side: 'enemy', stats: { stores: 3, fitness: 4, mind: 3 }, position: STARTS.wild, profile: 'raider', maxEnergy: V.wildEnergy },
  ],
  objects: [
    ...arenaObjects(BURNING_VILLAGE_ARENA).map((o) => (o.kind === 'grass' && startsBurning(o.position)
      ? { ...o, burning: TUNING.reactions.burnRounds.grass, temperature: GRASS_IGNITION + TUNING.reactions.burningHeat, ignitedBy: 'wild' }
      : o)),
  ],
  river: arenaRiver(BURNING_VILLAGE_ARENA),
  obstacles: arenaObstacles(BURNING_VILLAGE_ARENA),
  villagers: VILLAGERS,
  beats: BEATS,
  goal: { kind: 'rescue', needed: V.needed, rounds: V.rounds, safeX: V.villagerSafeX },
  wind: { ...V.wind },
  rules: { fireDamage: V.fireDamage, scaldDamage: V.scaldDamage, riverDamage: V.riverDamage, fallFactor: V.fallFactor, shoveFactor: V.shoveFactor,
    bodyCurve: TUNING.body.curve, fatigue: TUNING.body.fatigue, strain: TUNING.body.strain, regenScale: TUNING.body.regenScale },
};

/** The player's wards before round 1 (the raider sets its own from its profile). */
export const BURNING_VILLAGE_PREFIGHT = [{ casterId: 'player', wardType: 'object' as const, pool: V.playerWard }];
