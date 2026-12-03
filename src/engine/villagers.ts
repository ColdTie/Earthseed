/**
 * Villagers fleeing the fire. At the end of every round each one walks a little way
 * toward safety on its own: to a crossing (the bridge, or river ice), over it, and on
 * to the far bank. They won't walk into fire or onto a burning bridge; they wait.
 * Fire that reaches them, or a bridge that burns under them, means they are lost.
 */
import { TUNING } from '../data/tuning';
import type { Encounter, EncounterResult, Vec2, Villager } from './types';
import { inRotatedRect } from './geometry';
import { bridgeIntact, inRiver, isFrozen, onBridge } from './hazards';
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

/** Across the river from where they started (west of the centre line). */
export function acrossRiver(state: Encounter, p: Vec2): boolean {
  const x = riverX(state, p.y);
  return x !== null && p.x < x;
}

export function isSafe(state: Encounter, p: Vec2): boolean {
  return !!state.goal && p.x <= state.goal.safeX;
}

interface Crossing {
  kind: 'bridge' | 'ice';
  east: Vec2;
  west: Vec2;
  burning: boolean;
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
    });
  }
  return out;
}

function safeSpot(state: Encounter, v: Villager, from: Vec2): Vec2 {
  const k = state.villagers.indexOf(v);
  return { x: (state.goal?.safeX ?? from.x) - 1.2, y: from.y + (k - 1) * 0.8 };
}

/** Where this villager is heading next: a list of points to walk through. */
export function villagerRoute(state: Encounter, v: Villager): { points: Vec2[]; note?: string } {
  if (acrossRiver(state, v.position)) return { points: [safeSpot(state, v, v.position)] };
  const options = crossings(state);
  if (options.length === 0) return { points: [], note: 'no way across' };
  // Prefer a crossing that isn't burning; among those, the shortest walk.
  const len = (c: Crossing) => Math.hypot(c.east.x - v.position.x, c.east.y - v.position.y);
  const open = options.filter((c) => !c.burning);
  const pick = (open.length > 0 ? open : options).sort((a, b) => len(a) - len(b))[0]!;
  const onIt = pick.kind === 'bridge' && onBridge(state, v.position);
  const points = onIt ? [pick.west, safeSpot(state, v, pick.west)] : [pick.east, pick.west, safeSpot(state, v, pick.west)];
  return { points, ...(pick.burning ? { note: 'the bridge is burning' } : {}) };
}

/** Why a villager won't step onto `p` (null if it will). `onBridgeAlready` lets them run off a burning bridge. */
function unsafeFor(state: Encounter, p: Vec2, onBridgeAlready: boolean): string | null {
  if (inRiver(state, p)) return 'the river';
  for (const o of state.obstacles) if (inRotatedRect(p, o.center, o.halfX, o.halfY, o.rotation, 0.2)) return 'a house';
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

/** End of a round: every villager still on the way walks up to one step toward safety. */
export function moveVillagers(state: Encounter): void {
  const step = 0.1;
  for (const v of state.villagers) {
    if (v.status === 'safe' || v.status === 'lost') continue;
    const route = villagerRoute(state, v);
    const startedOnBridge = onBridge(state, v.position);
    let budget: number = V.villagerStep;
    let moved = 0;
    let why: string | null = route.note ?? null;
    let p = { ...v.position };
    for (const target of route.points) {
      while (budget > 1e-9) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 1e-6) break;
        const s = Math.min(step, d, budget);
        const q = { x: p.x + (dx / d) * s, y: p.y + (dy / d) * s };
        const block = unsafeFor(state, q, startedOnBridge);
        if (block) {
          why = block;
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
    } else if (moved < 0.05) {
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
