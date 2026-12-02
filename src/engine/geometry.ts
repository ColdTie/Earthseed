/** Small pure 2D geometry helpers shared by the engine and the arena layout. */
export interface P2 {
  x: number;
  y: number;
}

export function distanceToSegment(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distanceToPolyline(p: P2, points: readonly P2[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) best = Math.min(best, distanceToSegment(p, points[i]!, points[i + 1]!));
  return best;
}

/** Point inside an axis-aligned rectangle centred on `center`. */
export function inRect(p: P2, center: P2, halfX: number, halfY: number): boolean {
  return Math.abs(p.x - center.x) <= halfX && Math.abs(p.y - center.y) <= halfY;
}

export function unit(dx: number, dy: number): P2 {
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}
