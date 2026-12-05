import { TUNING } from '../data/tuning';
import { actor } from './arena';
import { abel, shareOfBody } from './body';
import { canAct, planStrike, walkTarget } from './fight';
import { dist } from './geometry';
import { pushCost, tracePush, type PushTrace } from './shove';
import { sleepCost, sleepTurns } from './spells';
import type { Action, FightState, Vec2 } from './types';

export interface Preview {
  ok: boolean;
  /** One plain line saying what will happen. */
  line: string;
  /** Joules it takes from Abel now. */
  cost: number;
  /** The same as a share of his whole body. */
  share: number;
  /** A drain that keeps going every turn after this. */
  upkeepShare?: number;
  /** Where Abel walks first. */
  walkTo?: Vec2;
  /** Where the target ends up. */
  shove?: PushTrace;
}

const TREE_NAMES: Record<string, string> = {
  oak: 'the oak',
  birch: 'the birch',
  pineWest: 'the pine',
  pineSouth: 'the pine',
  pineEast: 'the pine',
};

const m = (x: number) => `${x.toFixed(1)} m`;

function nameOf(s: FightState, id: string): string {
  const tree = TREE_NAMES[id];
  if (tree) return tree;
  return actor(s, id).name;
}

/** What an action would do, in one plain line, with its cost. Pure: the state is not changed. */
export function previewAction(s: FightState, a: Action): Preview {
  const ok = canAct(s, a);
  const none = { ok, cost: 0, share: 0 };
  switch (a.kind) {
    case 'pickUp':
      return { ...none, line: ok ? 'Pick up the branch.' : 'The branch is too far.' };
    case 'walk': {
      const to = walkTarget(s, a.to);
      const d = dist(abel(s).pos, to);
      return { ...none, ok: ok && d > 0.05, line: d > 0.05 ? `Walk ${m(d)}.` : 'You can’t walk there.', walkTo: to };
    }
    case 'wait': {
      const line =
        s.beat === 'holding' ? 'Keep still while the gem holds him.' : s.mission === 'night' ? 'Keep still in the dark and let them walk on.' : 'Hold your ground and let them come.';
      return { ...none, line };
    }
    case 'sleep': {
      const t = actor(s, a.target);
      const cost = sleepCost(a.force);
      const turns = sleepTurns(a.force);
      let line = turns === null ? `${cap(t.name)} sleeps till morning.` : `${cap(t.name)} dozes off for ${turns} turn${turns === 1 ? '' : 's'}.`;
      if (!ok) line = dist(abel(s).pos, t.pos) > TUNING.sleep.range ? `${cap(t.name)} is too far: come within ${TUNING.sleep.range} m.` : `You can’t put ${t.name} to sleep now.`;
      return { ok, line, cost, share: shareOfBody(s, cost) };
    }
    case 'lend': {
      const cost = TUNING.night.lendCost;
      const line = ok ? `The gem holds the mage one more turn: ${s.hold + 1} in all.` : s.lent ? 'You have lent it strength this turn.' : 'The gem holds no one.';
      return { ok, line, cost, share: shareOfBody(s, cost) };
    }
    case 'release':
      return {
        ...none,
        line: 'The ward fades. You keep the branch.',
        upkeepShare: -shareOfBody(s, TUNING.branch.shellUpkeep),
      };
    case 'strike': {
      const t = actor(s, a.target);
      const plan = planStrike(s, a.target);
      if (!plan) {
        if (!s.hasBranch) return { ...none, line: 'You have nothing to hit with.' };
        const why = s.walked > 0.05 ? ' End the turn to walk again.' : ' Close in, or let him come.';
        return { ...none, line: `${cap(t.name)} is out of reach.${why}` };
      }
      const cost = TUNING.branch.swingCost;
      let line: string;
      if (s.beat === 'firstStrike') line = `Swing the branch at ${t.name}.`;
      else if (t.state === 'dazed') line = `He’s down. One blow knocks ${t.name} out.`;
      else {
        const hits = s.shellOn ? TUNING.branch.shelledHits : TUNING.branch.bareHits;
        const what = s.shellOn ? 'the warded branch' : 'the branch';
        line = t.strength - hits <= 0 ? `Club ${t.name} with ${what}: he goes down.` : `Hit ${t.name} with ${what}: he staggers.`;
      }
      const walk = plan.walk > 0.05 ? plan.approach : undefined;
      return { ok, line, cost, share: shareOfBody(s, cost), ...(walk ? { walkTo: walk } : {}) };
    }
    case 'push': {
      const t = actor(s, a.target);
      const me = abel(s);
      const cost = pushCost(t.massKg, a.force);
      const tr = tracePush(s, t.id, a.force);
      const ko = tr.knockout;
      let line: string;
      switch (tr.outcome) {
        case 'river':
          line = `Shoves ${t.name} ${m(tr.distance)}, into the river.`;
          break;
        case 'edge':
          line = `Sends ${t.name} over the bank.`;
          break;
        case 'tree':
          line = ko ? `Slams ${t.name} into ${nameOf(s, tr.other!)}: out cold.` : `Slams ${t.name} into ${nameOf(s, tr.other!)}: he’s dazed.`;
          break;
        case 'collide': {
          const o = actor(s, tr.other!);
          line = ko ? `Throws ${t.name} into ${o.name}: he’s out cold, and ${o.name} goes down.` : `Throws ${t.name} into ${o.name}: both go down.`;
          break;
        }
        case 'knockedDown':
          line = ko ? `Knocks ${t.name} out cold, ${m(tr.distance)} back.` : `Knocks ${t.name} flat, ${m(tr.distance)} back. He’ll get up.`;
          break;
        case 'moved':
          line = ko ? `Knocks ${t.name} out cold, ${m(tr.distance)} back.` : `Shoves ${t.name} ${m(tr.distance)} back. He keeps his feet.`;
          break;
      }
      if (!ok) line = dist(me.pos, t.pos) > TUNING.push.range ? `${cap(t.name)} is too far for a push.` : line;
      return { ok, line, cost, share: shareOfBody(s, cost), shove: tr };
    }
  }
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
