export interface Point {
  x: number;
  y: number;
}

/** A movable or static prop that is also an engine world object. */
export interface PropDef {
  id: string;
  /** Display name for lists and the feed. */
  name: string;
  kind: string; // engine kind, matched by target runes ('stone', 'water', 'log')
  material: string; // engine material id
  mass: number; // kg (engine and physics)
  temperature: number; // °C
  position: Point;
  shape: 'boulder' | 'rock' | 'log' | 'barrel' | 'puddle' | 'deadTree' | 'bridge';
  /** Visual and collider size: radius for round things, length for logs, height for dead trees. */
  size: number;
  /** Rotation about the vertical axis, radians. */
  rotation?: number;
}

export interface HouseDef {
  /** Engine object id: houses can burn. */
  id: string;
  position: Point;
  width: number; // along x before rotation
  depth: number; // along y before rotation
  height: number; // wall height
  rotation: number; // radians
}

/** A patch of dry grass: an engine object that catches fire and carries it. */
export interface GrassDef {
  id: string;
  position: Point;
  radius: number;
}

export interface TreeDef {
  type: 'pine';
  position: Point;
  height: number;
}

export interface ArenaDef {
  id: string;
  name: string;
  tile: { width: number; depth: number; soilDepth: number };
  river: {
    points: Point[]; // centre line, south to north
    width: number; // flat bed width
    bankSlope: number; // horizontal run of each sloped bank
    bedDepth: number; // depth of the bed below the banks
    waterLevel: number; // height of the water surface
  };
  bridge: { center: Point; length: number; width: number; deckHeight: number };
  path: { points: Point[]; width: number };
  houses: HouseDef[];
  grass: GrassDef[];
  trees: TreeDef[];
  props: PropDef[];
  /** Start points by caster id. */
  starts: Record<string, Point>;
  /** Seed for decoration and terrain jitter. */
  decorSeed: number;
}
