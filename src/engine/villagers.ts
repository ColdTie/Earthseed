/**
 * Villagers fleeing the fire. At the end of every round each one walks a little way
 * toward safety on its own: to a crossing (the bridge, or river ice), over it, and on
 * to the far bank. They won't walk into fire or onto a burning bridge; they wait.
 * Fire that reaches them, or a bridge that burns under them, means they are lost.
 */
import { TUNING } from '../data/tuning';
import type { Encounter, EncounterResult, Vec2, Villager } from './types';
import { inRotatedRect } from './geometry';
import { bridgeIntact, inRiver, isFrozen, onBridge, onRiverIce } from './hazards';
import { distanceToPolyline } from './geometry';
import { isBurning } from './fire';
import { log } from './log';

const V = TUNING.village;

/** x of the river's centre line at height y. */
export function riverX(state: Encounter, y: number): number | null {
  const pts = state.river?.points;
  if (!pts || pts.length === 0) return null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (y >= a.y && y <= b.y) return b.y === a.y ? a.x : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  }
  return y < pts[0]!.y ? pts[0]!.x : pts[pts.length - 1]!.x;
}

/** Across the river from where they started: west of it, and off the water, ice and bridge. */
export function acrossRiver(state: Encounter, p: Vec2): boolean {
  const r = state.river;
  const x = riverX(state, p.y);
  if (!r || x === null || p.x >= x) return false;
  return distanceToPolyline(p, r.points) > r.halfWidth && !onBridge(state, p) && !onRiverIce(state, p);
}

export function isSafe(state: Encounter, p: Vec2): boolean {
  return !!state.goal && p.x <= state.goal.safeX;
}

interface Crossing {
  kind: 'bridge' | 'ice';
  east: Vec2;
  west: Vec2;
  burning: boolean;
  /** The river strip frozen into this crossing. */
  stripId?: string;
}

/** Ways over the river: the bridge (while it stands) and every frozen strip of river. */
export function crossings(state: Encounter): Crossing[] {
  const out: Crossing[] = [];
  const b = state.river?.bridge;
  if (b && bridgeIntact(state)) {
    const obj = state.objects.find((o) => o.id === b.id);
    out.push({
      kind: 'bridge',
      east: { x: b.center.x + b.halfLength + 0.3, y: b.center.y },
      west: { x: b.center.x - b.halfLength - 0.3, y: b.center.y },
      burning: !!obj && isBurning(obj),
    });
  }
  const half = state.river?.halfWidth ?? 1.5;
  for (const o of state.objects) {
    if (!o.river || !isFrozen(o) || o.height > 0) continue;
    out.push({
      kind: 'ice',
      east: { x: o.position.x + half + 0.4, y: o.position.y },
      west: { x: o.position.x - half - 0.4, y: o.position.y },
      burning: false,
      stripId: o.id,
    });
  }
  return out;
}

function safeSpot(state: Encounter, v: Villager, from: Vec2): Vec2 {
  const k = state.villagers.indexOf(v);
  return { x: (state.goal?.safeX ?? from.x) - 1.2, y: from.y + (k - 1) * 0.8 };
}

/** The crossing a villager is standing on, if any. */
function crossingUnder(state: Encounter, options: Crossing[], p: Vec2): Crossing | null {
  if (onBridge(state, p)) return options.find((c) => c.kind === 'bridge') ?? null;
  if (!onRiverIce(state, p)) return null;
  const half = TUNING.village.riverStripLength / 2;
  return options.find((c) => c.kind === 'ice' && Math.abs(c.east.y - p.y) <= half) ?? null;
}

/** Side by side at a crossing, so villagers don't stand on one spot. */
function lane(state: Encounter, v: Villager, p: Vec2): Vec2 {
  const k = state.villagers.indexOf(v);
  return { x: p.x, y: p.y + (k - 1) * V.villagerSpacing };
}

/** Where this villager is heading next: a list of points to walk through. */
export function villagerRoute(state: Encounter, v: Villager): { points: Vec2[]; note?: string } {
  if (acrossRiver(state, v.position)) return { points: [safeSpot(state, v, v.position)] };
  const options = crossings(state);
  // Already on the bridge or the ice: keep going the way they were, to the far end.
  const under = crossingUnder(state, options, v.position);
  if (under) {
    const west = lane(state, v, under.west);
    return { points: [{ x: west.x, y: v.position.y }, west, safeSpot(state, v, west)] };
  }
  if (options.length === 0) return { points: [], note: 'no way across' };
  // Prefer a crossing that isn't burning; among those, the shortest walk.
  const len = (c: Crossing) => Math.hypot(c.east.x - v.position.x, c.east.y - v.position.y);
  const open = options.filter((c) => !c.burning);
  const pick = (open.length > 0 ? open : options).sort((a, b) => len(a) - len(b))[0]!;
  const east = lane(state, v, pick.east);
  const west = lane(state, v, pick.west);
  return { points: [east, west, safeSpot(state, v, west)], ...(pick.burning ? { note: 'the bridge is burning' } : {}) };
}

/** Why a villager won't step onto `p` (null if it will). `onBridgeAlready` lets them run off a burning bridge. */
function unsafeFor(state: Encounter, p: Vec2, onBridgeAlready: boolean): string | null {
  if (inRiver(state, p)) return 'the river';
  for (const o of state.obstacles) if (inRotatedRect(p, o.center, o.halfX, o.halfY, o.rotation, 0.2)) return 'a house';
  for (const c of state.casters) {
    if (c.knockedOut !== null) continue;
    if (Math.hypot(c.position.x - p.x, c.position.y - p.y) < TUNING.movement.bodyRadius * 2) return `${c.name} is in the way`;
  }
  for (const o of state.objects) {
    if (!isBurning(o)) continue;
    const isBridge = o.id === state.river?.bridge?.id;
    if (isBridge) {
      if (!onBridgeAlready && onBridge(state, p)) return 'the bridge is burning';
      continue;
    }
    if (Math.hypot(o.position.x - p.x, o.position.y - p.y) < (o.radius ?? 0.5) + V.villagerFear) return 'fire ahead';
  }
  for (const o of state.objects) {
    if (o.destroyed || o.wornBy || o.burning) continue;
    if (o.temperature >= TUNING.reactions.scaldTemp && o.material !== 'water' && Math.hypot(o.position.x - p.x, o.position.y - p.y) < (o.radius ?? 0.5) + TUNING.reactions.scaldReach) return 'too hot to pass';
  }
  return null;
}

/** A step toward `dir`, turned aside just enough to walk around a mage in the way. */
function stepAround(state: Encounter, p: Vec2, dir: Vec2, s: number): Vec2 {
  const clear = (q: Vec2) => state.casters.every((c) => c.knockedOut !== null || Math.hypot(c.position.x - q.x, c.position.y - q.y) >= TUNING.movement.bodyRadius * 2);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.4, -1.4]) {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const q = { x: p.x + (dir.x * cos - dir.y * sin) * s, y: p.y + (dir.x * sin + dir.y * cos) * s };
    if (clear(q)) return q;
  }
  return { x: p.x + dir.x * s, y: p.y + dir.y * s };
}

/** End of a round: every villager still on the way walks up to one step toward safety. */
export function moveVillagers(state: Encounter): void {
  const step = 0.1;
  for (const v of state.villagers) {
    if (v.status === 'safe' || v.status === 'lost' || v.status === 'home') continue;
    const route = villagerRoute(state, v);
    const startedOnBridge = onBridge(state, v.position);
    let budget: number = V.villagerStep;
    let moved = 0;
    let why: string | null = route.note ?? null;
    let p = { ...v.position };
    let blocked = false;
    for (const target of route.points) {
      while (budget > 1e-9) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 1e-6) break;
        const s = Math.min(step, d, budget);
        const q = stepAround(state, p, { x: dx / d, y: dy / d }, s);
        const block = unsafeFor(state, q, startedOnBridge);
        if (block) {
          why = block;
          blocked = true;
          budget = 0;
          break;
        }
        p = q;
        budget -= s;
        moved += s;
      }
      if (budget <= 1e-9) break;
    }
    v.position = p;
    if (isSafe(state, p)) {
      v.status = 'safe';
      delete v.note;
      log(state, null, `${v.name} reaches the far bank, safe.`);
    } else if (moved < 0.05 || blocked) {
      // Stopped by something: they wait there until it clears.
      v.status = 'waiting';
      v.note = why ?? 'waiting';
    } else {
      v.status = 'walking';
      if (why) v.note = why;
      else delete v.note;
    }
  }
}

/** End of a round, after the fire has spread: anyone the fire reached is lost. */
export function checkVillagers(state: Encounter): void {
  for (const v of state.villagers) {
    if (v.status === 'safe' || v.status === 'lost') continue;
    const caught = state.objects.find((o) => {
      if (!isBurning(o)) return false;
      if (o.id === state.river?.bridge?.id) return onBridge(state, v.position);
      return Math.hypot(o.position.x - v.position.x, o.position.y - v.position.y) < (o.radius ?? 0.5) * 0.8;
    });
    if (caught) {
      v.status = 'lost';
      v.note = 'caught by the fire';
      log(state, null, `${v.name} is caught by the fire and flees into the forest.`);
    }
  }
}

export function villagerCounts(state: Encounter): { safe: number; lost: number; onTheWay: number } {
  const safe = state.villagers.filter((v) => v.status === 'safe').length;
  const lost = state.villagers.filter((v) => v.status === 'lost').length;
  return { safe, lost, onTheWay: state.villagers.length - safe - lost };
}

/** Result of a rescue goal so far (null while it is still open). The round limit is checked at the end of each round. */
export function goalResult(state: Encounter): EncounterResult | null {
  const g = state.goal;
  if (!g) return null;
  const { safe, onTheWay } = villagerCounts(state);
  if (safe >= g.needed && onTheWay === 0) return { winner: 'player', reason: 'rescued' };
  if (safe + onTheWay < g.needed) return { winner: 'enemy', reason: 'failed' };
  return null;
}
