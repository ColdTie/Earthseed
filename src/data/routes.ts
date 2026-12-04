import type { Action } from '../engine/types';

/**
 * Known ways through the riverbank, used by the engine tests and the browser playtest.
 * Walks name ground points; the browser test clicks them on screen.
 */
const opening: Action[] = [
  { kind: 'pickUp' },
  { kind: 'strike', target: 'rearguard' },
];
/** Turn the ward off, let them come, then the first bare-branch hit that earns the push lesson. */
const lesson: Action[] = [...opening, { kind: 'release' }, { kind: 'wait' }, { kind: 'strike', target: 'sergeant' }];

export const ROUTES: Record<'river' | 'oak' | 'force' | 'branch' | 'collapse', Action[]> = {
  /** Step out of the red rings, south of each man, and blast him into the river. */
  river: [
    ...lesson,
    { kind: 'walk', to: { x: -0.23, y: -2.3 } },
    { kind: 'push', target: 'sergeant', force: 0.62 },
    { kind: 'walk', to: { x: 0.4, y: -3.6 } },
    { kind: 'push', target: 'spearman', force: 0.75 },
  ],
  /** Slam the young soldier into the oak, finish him while he's dazed, then the staggered sergeant. */
  oak: [
    ...lesson,
    { kind: 'walk', to: { x: -0.09, y: -2.5 } },
    { kind: 'push', target: 'spearman', force: 0.5 },
    { kind: 'strike', target: 'spearman' },
    { kind: 'strike', target: 'sergeant' },
  ],
  /** Step out of both rings, then blast each man hard enough that he stays down. */
  force: [
    ...lesson,
    { kind: 'walk', to: { x: -3.7, y: -1.4 } },
    { kind: 'push', target: 'sergeant', force: 0.75 },
    { kind: 'push', target: 'spearman', force: 0.75 },
  ],
  /** Never turn the ward off: club them both while it drinks you. */
  branch: [...opening, { kind: 'wait' }, { kind: 'strike', target: 'sergeant' }, { kind: 'strike', target: 'spearman' }],
  /** Keep the ward and do nothing: it and the swords bleed you out. */
  collapse: [...opening, { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' }],
};
