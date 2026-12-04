import { TUNING } from '../data/tuning';
import { fighting } from '../engine/arena';
import { canAct, canRelease, isOver } from '../engine/fight';
import { previewAction } from '../engine/preview';
import type { Action, FightState } from '../engine/types';
import type { MenuItem } from './hud';

export interface ActionItem extends MenuItem {
  /** Run straight away, or open the force slider first. */
  action: Action | { kind: 'pushSetup'; target: string };
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** Default force for the slider when it opens. */
export const DEFAULT_FORCE = 0.5;

/** What can be done to a thing right now: only what would work, plus a greyed reason for near misses. */
export function menuFor(s: FightState, thing: string): { title: string; items: ActionItem[] } | null {
  if (isOver(s)) return null;
  const held = s.hasBranch && (thing === 'branch' || thing === 'abel');
  if (thing === 'branch' && !s.hasBranch) {
    const a: Action = { kind: 'pickUp' };
    const p = previewAction(s, a);
    return { title: 'Fallen branch', items: [{ id: 'pickUp', verb: 'Pick up', line: p.line, enabled: p.ok, action: a, isNew: true }] };
  }
  if (thing === 'abel' || held) {
    const items: ActionItem[] = [];
    if (s.shellOn && s.unlocked.includes('release')) {
      const a: Action = { kind: 'release' };
      const p = previewAction(s, a);
      items.push({ id: 'release', verb: 'Turn off the ward', line: `${p.line} Stops the drain.`, enabled: canRelease(s), action: a, isNew: !s.spoken.includes('released') });
    }
    items.push({ id: 'wait', verb: 'End turn', line: previewAction(s, { kind: 'wait' }).line, enabled: true, action: { kind: 'wait' } });
    return { title: held ? 'Abel, with the branch' : 'Abel', items };
  }
  const t = s.actors.find((a) => a.id === thing);
  if (!t || t.kind !== 'soldier' || !fighting(t)) return null;
  const items: ActionItem[] = [];
  const strike: Action = { kind: 'strike', target: t.id };
  const sp = previewAction(s, strike);
  items.push({
    id: 'strike',
    verb: s.hasBranch ? 'Strike with the branch' : 'Strike',
    line: sp.line,
    cost: sp.ok ? sp.share : undefined,
    enabled: sp.ok,
    action: strike,
    isNew: s.beat === 'firstStrike',
  });
  if (s.unlocked.includes('push')) {
    const push: Action = { kind: 'push', target: t.id, force: DEFAULT_FORCE };
    const pp = previewAction(s, push);
    items.push({
      id: 'push',
      verb: 'Push · air',
      line: pp.ok ? 'A blast of pressure. Hard enough, it knocks him out.' : pp.line,
      cost: pp.ok ? pp.share : undefined,
      enabled: canAct(s, push),
      action: { kind: 'pushSetup', target: t.id },
      isNew: !s.spoken.includes('firstPush'),
    });
  }
  return { title: cap(t.name), items };
}

/** A short hover label for any thing. */
export function tipFor(s: FightState, thing: string): string | null {
  if (thing === 'branch') return s.hasBranch ? 'Abel' : 'A fallen branch';
  const a = s.actors.find((x) => x.id === thing);
  if (!a) return null;
  if (a.kind === 'abel') return 'Abel';
  if (a.kind === 'family') return `${a.name}: keep them safe`;
  switch (a.state) {
    case 'dead':
      return `${cap(a.name)}: dead`;
    case 'out':
      return `${cap(a.name)}: knocked out`;
    case 'dazed':
      return `${cap(a.name)}: dazed, one blow will finish it`;
    case 'up':
      return a.strength < a.maxStrength ? `${cap(a.name)}: staggered` : cap(a.name);
    default:
      return null;
  }
}

/** Things worth a pulsing ring: whatever the story has just taught. */
export function pulseTargets(s: FightState): string[] {
  if (isOver(s)) return [];
  if (!s.hasBranch) return ['branch'];
  if (s.beat === 'firstStrike') return s.actors.filter((a) => a.kind === 'soldier' && canAct(s, { kind: 'strike', target: a.id })).map((a) => a.id);
  if (canRelease(s) && !s.spoken.includes('released')) return ['abel'];
  if (s.unlocked.includes('push') && !s.spoken.includes('firstPush')) return s.actors.filter(fighting).map((a) => a.id);
  return [];
}

/** Banner for Abel's turn number `turn` (the first fight turn reads as turn 1). */
export const turnLabel = (turn: number): string => `Turn ${turn - 1} · your move`;

/** Turn banner text. */
export function turnText(s: FightState): string | null {
  if (s.beat === 'intro' || s.beat === 'firstStrike' || isOver(s)) return null;
  return turnLabel(s.turn);
}

export const SHELL_SHARE = TUNING.branch.shellUpkeep / TUNING.body.abelMax;
