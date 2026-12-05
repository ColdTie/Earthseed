import { TUNING } from '../data/tuning';
import { add, dist, enterCircle, len, norm, scale, sub } from './geometry';
import type { Actor, Arena, FightState, Vec2 } from './types';

/** Bodies this close count as touching, so rounding can't pin a walker in place. */
const CONTACT_SLACK = 0.02;

export const inRiver = (arena: Arena, p: Vec2): boolean => arena.riverBankY !== null && p.y > arena.riverBankY;

export const onTile = (arena: Arena, p: Vec2): boolean =>
  p.x >= arena.minX && p.x <= arena.maxX && p.y >= arena.minY && p.y <= arena.maxY;

/** Bodies that stand in the way: people on their feet, lying dazed, or asleep. */
export const isObstacle = (a: Actor): boolean => a.state === 'up' || a.state === 'dazed' || a.state === 'asleep';

export const fighting = (a: Actor): boolean => a.kind === 'soldier' && (a.state === 'up' || a.state === 'dazed');

export function actor(state: FightState, id: string): Actor {
  const a = state.actors.find((x) => x.id === id);
  if (!a) throw new Error(`no actor ${id}`);
  return a;
}

/**
 * The furthest point a walker can reach going straight from `from` toward `to`, at most `maxDist`,
 * without entering the river, leaving the tile, or touching a tree or another standing body.
 */
export function clampWalk(state: FightState, moverId: string, from: Vec2, to: Vec2, maxDist: number): Vec2 {
  const R = TUNING.move.personRadius;
  const wanted = Math.min(dist(from, to), maxDist);
  if (wanted < 1e-6) return { ...from };
  const dir = norm(sub(to, from));
  let end = add(from, scale(dir, wanted));
  let t = 1;
  for (const thing of [...state.arena.trees, ...state.arena.blockers]) {
    const hit = enterCircle(from, end, thing.pos, thing.radius + R);
    if (hit !== null) t = Math.min(t, hit);
  }
  for (const other of state.actors) {
    if (other.id === moverId || !isObstacle(other)) continue;
    // Someone already touching may be stepped past.
    if (dist(from, other.pos) <= 2 * R + CONTACT_SLACK) continue;
    const hit = enterCircle(from, end, other.pos, 2 * R);
    if (hit !== null) t = Math.min(t, hit);
  }
  // River and tile edge: back off until clear, in small steps.
  const a = state.arena;
  const steps = Math.ceil((wanted * t) / 0.05);
  let last = { ...from };
  for (let i = 1; i <= steps; i++) {
    const p = add(from, scale(dir, Math.min(wanted * t, i * 0.05)));
    if (inRiver(a, { x: p.x, y: p.y + R * 0.5 }) || !onTile(a, p)) break;
    last = p;
  }
  end = last;
  return len(sub(end, from)) < 1e-6 ? { ...from } : end;
}
