export interface ScreenCandidate {
  id: string;
  role: 'target' | 'aim';
  x: number; // px
  y: number; // px
}

/** Candidates within `radius` px of the click, nearest first. */
export function pickAt(points: readonly ScreenCandidate[], click: { x: number; y: number }, radius: number): ScreenCandidate[] {
  return points
    .map((p) => ({ p, d: Math.hypot(p.x - click.x, p.y - click.y) }))
    .filter((e) => e.d <= radius)
    .sort((a, b) => a.d - b.d || (a.p.id < b.p.id ? -1 : 1))
    .map((e) => e.p);
}
