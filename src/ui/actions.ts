import { NIGHT_LANTERN } from '../data/night';
import { TUNING } from '../data/tuning';
import { WORDS } from '../data/words';
import { fighting } from '../engine/arena';
import { canAct, canRelease, isOver } from '../engine/fight';
import { coverAt, type Cover } from '../engine/night';
import { previewAction } from '../engine/preview';
import type { Action, FightState, MissionId, TreeKind } from '../engine/types';
import type { MenuItem } from './hud';

/** The spells that open the strength slider before they are cast. */
export type SliderSpell = 'push' | 'sleep';

export interface ActionItem extends MenuItem {
  /** Run straight away, or open the strength slider first. */
  action: Action | { kind: 'castSetup'; spell: SliderSpell; target: string };
}

/** Each spell's name in a menu: what it does, then the word Abel says to cast it. */
export const SPELL_VERB = {
  push: `Push · ${WORDS.push.word}`,
  sleep: `Sleep · ${WORDS.sleep.word}`,
  release: `Turn off the ward · ${WORDS.release.word}`,
} as const;

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** Default force for the slider when it opens. */
export const DEFAULT_FORCE = 0.5;

/** What can be done to a thing right now: only what would work, plus a greyed reason for near misses. */
export function menuFor(s: FightState, thing: string): { title: string; items: ActionItem[] } | null {
  if (isOver(s)) return null;
  // Hiding from the lantern, Abel can only keep still: no magic, or the mage would feel it.
  if (s.beat === 'hiding') {
    if (thing !== 'abel') return null;
    return { title: 'Abel', items: [endTurnItem(s)] };
  }
  if (s.beat === 'holding') return holdMenu(s, thing);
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
      items.push({ id: 'release', verb: SPELL_VERB.release, line: `${p.line} Stops the drain.`, enabled: canRelease(s), action: a, isNew: !s.spoken.includes('released') });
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
      verb: SPELL_VERB.push,
      line: pp.ok ? 'A blast of pressure. Hard enough, it knocks him out.' : pp.line,
      cost: pp.ok ? pp.share : undefined,
      enabled: canAct(s, push),
      action: { kind: 'castSetup', spell: 'push', target: t.id },
      isNew: !s.spoken.includes('firstPush'),
    });
  }
  return { title: cap(t.name), items };
}

function endTurnItem(s: FightState): ActionItem {
  return { id: 'wait', verb: 'End turn', line: previewAction(s, { kind: 'wait' }).line, enabled: true, action: { kind: 'wait' } };
}

/**
 * While the gem holds the mage: Abel can lend it strength, and put the young soldier to sleep from
 * where he stands. The held mage and the sleepers offer nothing.
 */
function holdMenu(s: FightState, thing: string): { title: string; items: ActionItem[] } | null {
  if (thing === 'abel') {
    const items: ActionItem[] = [];
    if (s.unlocked.includes('lend')) {
      const a: Action = { kind: 'lend' };
      const p = previewAction(s, a);
      items.push({ id: 'lend', verb: 'Lend the gem strength', line: p.line, cost: p.ok ? p.share : undefined, enabled: p.ok, action: a, isNew: !s.spoken.includes('lent') });
    }
    items.push(endTurnItem(s));
    return { title: 'Abel', items };
  }
  const t = s.actors.find((a) => a.id === thing);
  if (!t || t.id !== NIGHT_LANTERN || t.state !== 'up' || !s.unlocked.includes('sleep')) return null;
  const p = previewAction(s, { kind: 'sleep', target: t.id, force: DEFAULT_FORCE });
  return {
    title: cap(t.name),
    items: [
      {
        id: 'sleep',
        verb: SPELL_VERB.sleep,
        line: p.ok ? 'Put him to sleep from where you stand. The more you spend, the longer he sleeps.' : p.line,
        cost: p.ok ? p.share : undefined,
        enabled: p.ok,
        action: { kind: 'castSetup', spell: 'sleep', target: t.id },
        isNew: true,
      },
    ],
  };
}

const TREE_NAME: Record<TreeKind, string> = { oldOak: 'the old oak', oak: 'the oak', birch: 'the birch', pine: 'the pine' };

/** How a spot hides Abel from the lantern, in a few words. */
export function coverText(c: Cover): string {
  switch (c.kind) {
    case 'lit':
      return 'In the lantern light: he will see you';
    case 'litNext':
      return 'The light will reach you when they move';
    case 'shade':
      return `Hidden behind ${TREE_NAME[c.tree.kind]}`;
    case 'dark':
      return 'Out of the light';
  }
}

/** A short hover label for any thing. */
export function tipFor(s: FightState, thing: string): string | null {
  if (thing === 'branch') return s.hasBranch ? 'Abel' : 'A fallen branch';
  const a = s.actors.find((x) => x.id === thing);
  if (!a) return null;
  if (a.kind === 'abel') return s.beat === 'hiding' || s.beat === 'holding' ? `Abel · ${coverText(coverAt(s, a.pos))}` : 'Abel';
  if (a.kind === 'family') return a.state === 'asleep' ? `${a.name}: asleep` : `${a.name}: keep them safe`;
  if (a.kind === 'mage') return s.hold > 0 ? `The mage: held by the gem, ${turns(s.hold)} left` : 'The mage: he can feel magic';
  if (s.mission === 'night' && a.state === 'asleep') return a.wakeIn === undefined ? `${cap(a.name)}: asleep till morning` : `${cap(a.name)}: dozing, wakes in ${turns(a.wakeIn)}`;
  if (s.mission === 'night' && a.state === 'up') return `${cap(a.name)}, with the lantern`;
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
  if (s.beat === 'holding') {
    // The young soldier until he sleeps; Abel too once the hold is about to slip.
    const out = canAct(s, { kind: 'sleep', target: NIGHT_LANTERN, force: DEFAULT_FORCE }) ? [NIGHT_LANTERN] : [];
    return s.hold <= 1 && canAct(s, { kind: 'lend' }) ? [...out, 'abel'] : out;
  }
  if (isOver(s) || s.mission === 'night') return [];
  if (!s.hasBranch) return ['branch'];
  if (s.beat === 'firstStrike') return s.actors.filter((a) => a.kind === 'soldier' && canAct(s, { kind: 'strike', target: a.id })).map((a) => a.id);
  if (canRelease(s) && !s.spoken.includes('released')) return ['abel'];
  if (s.unlocked.includes('push') && !s.spoken.includes('firstPush')) return s.actors.filter(fighting).map((a) => a.id);
  return [];
}

const turns = (n: number) => `${n} turn${n === 1 ? '' : 's'}`;

/**
 * Banner for Abel's turn number `turn`. At the riverbank the first fight turn reads as turn 1 (the
 * first blow came before it); at night every turn counts. While the gem holds the mage, `hold` says
 * for how many more turns.
 */
export const turnLabel = (turn: number, mission: MissionId = 'riverbank', hold?: number): string =>
  hold === undefined ? `Turn ${mission === 'night' ? turn : turn - 1} · your move` : `Turn ${turn} · the gem holds him: ${turns(hold)}`;

/** Turn banner text. */
export function turnText(s: FightState): string | null {
  if (s.beat === 'intro' || s.beat === 'firstStrike' || s.beat === 'asleep' || isOver(s)) return null;
  return turnLabel(s.turn, s.mission, s.beat === 'holding' ? s.hold : undefined);
}

/** What the turn banner says while the other side's turn plays. */
export const theirTurnText = (s: FightState): string => (s.beat === 'holding' ? 'The gem holds on…' : 'They move…');

/** The ghost of a walk at night is coloured by the cover where it ends. */
export function walkCover(s: FightState, to: { x: number; y: number }): { tip: string; bad: boolean; warn: boolean } | null {
  if (s.beat !== 'hiding' && s.beat !== 'holding') return null;
  const c = coverAt(s, to);
  return { tip: coverText(c), bad: c.kind === 'lit', warn: c.kind === 'litNext' };
}

export const SHELL_SHARE = TUNING.branch.shellUpkeep / TUNING.body.abelMax;
