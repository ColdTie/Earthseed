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

/** Point inside a rectangle rotated by `rotation` (counter-clockwise), grown by `margin`. */
export function inRotatedRect(p: P2, center: P2, halfX: number, halfY: number, rotation: number, margin = 0): boolean {
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  const c = Math.cos(-rotation);
  const s = Math.sin(-rotation);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= halfX + margin && Math.abs(ly) <= halfY + margin;
}

export function unit(dx: number, dy: number): P2 {
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/** The nearest point on a polyline to `p`, with the direction of the segment it lies on. */
export function nearestOnPolyline(p: P2, points: readonly P2[]): { point: P2; dir: P2; distance: number } {
  let best = { point: points[0] ?? { x: 0, y: 0 }, dir: { x: 0, y: 1 }, distance: Infinity };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.distance) best = { point: q, dir: unit(dx, dy), distance: d };
  }
  return best;
}

/** Which bank of a polyline river `p` is on: -1 or 1 (0 on the centre line). */
export function sideOfPolyline(p: P2, points: readonly P2[]): -1 | 0 | 1 {
  const n = nearestOnPolyline(p, points);
  const cross = n.dir.x * (p.y - n.point.y) - n.dir.y * (p.x - n.point.x);
  return cross > 1e-9 ? 1 : cross < -1e-9 ? -1 : 0;
}

/** Distance along the polyline (from its first point) to the point nearest `p`: a river's downstream order. */
export function arcAlongPolyline(p: P2, points: readonly P2[]): number {
  let best = Infinity;
  let arc = 0;
  let run = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = distanceToSegment(p, a, b);
    if (d < best) {
      best = d;
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len)));
      arc = run + t * len;
    }
    run += len;
  }
  return arc;
}
