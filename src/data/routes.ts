import type { Action } from '../engine/types';

/**
 * Known ways through the riverbank, used by the engine tests and the browser playtest.
 * Walks name ground points; the browser test clicks them on screen.
 *
 * After the first blow the young soldier runs, the sergeant holds for a turn, then charges on
 * turn 3 and the gem teaches the push. Every route below is a way to deal with that charge.
 */
const opening: Action[] = [
  { kind: 'pickUp' },
  { kind: 'strike', target: 'rearguard' },
];

export const ROUTES: Record<'river' | 'oak' | 'force' | 'branch' | 'collapse', Action[]> = {
  /** Work round south of him, out of his charge, and blast him north into the river. */
  river: [
    ...opening,
    { kind: 'release' },
    { kind: 'walk', to: { x: -0.64, y: -3.29 } },
    { kind: 'wait' },
    { kind: 'walk', to: { x: 0.36, y: -5.02 } },
    { kind: 'push', target: 'sergeant', force: 0.62 },
  ],
  /** Sidestep the charge, slam him into the oak, and finish him while he's dazed. */
  oak: [
    ...opening,
    { kind: 'release' },
    { kind: 'walk', to: { x: -0.2, y: -0.3 } },
    { kind: 'wait' },
    { kind: 'walk', to: { x: 0.58, y: -1.47 } },
    { kind: 'wait' },
    { kind: 'push', target: 'sergeant', force: 0.5 },
    { kind: 'strike', target: 'sergeant' },
  ],
  /** Meet the charge with a blast hard enough that he stays down. */
  force: [...opening, { kind: 'release' }, { kind: 'wait' }, { kind: 'push', target: 'sergeant', force: 0.75 }],
  /** Never turn the ward off: club him when he comes, while it drinks you. */
  branch: [...opening, { kind: 'walk', to: { x: -0.11, y: -0.36 } }, { kind: 'wait' }, { kind: 'strike', target: 'sergeant' }],
  /** Keep the ward and do nothing: it and the sword bleed you out. */
  collapse: [...opening, { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }],
};

/**
 * Known ways through the night camp, after the gem has woken Abel. The men walk one stop along the
 * deer track each turn and reach the fire on the fourth; then the gem holds the mage for a few turns
 * while Abel deals with the young soldier.
 */
const approach: Action[] = [
  { kind: 'walk', to: { x: 2.0, y: -3.4 } },
  { kind: 'wait' },
  { kind: 'walk', to: { x: 1.2, y: -4.0 } },
  { kind: 'wait' },
  { kind: 'wait' },
  { kind: 'wait' },
];

export const NIGHT_ROUTES: Record<'hidden' | 'slept' | 'dozed' | 'broke' | 'caught', Action[]> = {
  /** Slip south-west into the hollow behind the old oak, out of the track's light, and let them pass. */
  hidden: approach,
  /** From the hollow, lend the gem strength, then put the young soldier to sleep till morning. */
  slept: [...approach, { kind: 'lend' }, { kind: 'sleep', target: 'spearman', force: 0.8 }],
  /** Wait a turn, then spend as little as the spell allows: he only dozes. */
  dozed: [...approach, { kind: 'wait' }, { kind: 'sleep', target: 'spearman', force: 0 }],
  /** Do nothing while the gem holds the mage: the hold runs out and he breaks free. */
  broke: [...approach, { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }],
  /** Stay by the fire: the lantern finds him on the third turn. */
  caught: [{ kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }],
};
