/** Plain-English lists of what a spell touches: "3 puddles, the rain barrel, 7 river strips". */

const PLURALS: Record<string, string> = {
  'dry grass': 'patches of dry grass',
};

export function plural(name: string, n: number): string {
  if (n === 1) return `the ${name}`;
  const p = PLURALS[name] ?? (name.endsWith('s') ? name : `${name}s`);
  return `${n} ${p}`;
}

/** Group ids by name, keep first-seen order, and spell them out. */
export function describeTouches(ids: readonly string[], nameOf: (id: string) => string): string {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const n = nameOf(id);
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const parts = [...counts].map(([n, k]) => plural(n, k));
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
