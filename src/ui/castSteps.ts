/**
 * The steps of building a spell, spelled out: pick a verb, pick what it acts on,
 * pick where it goes, cast. Pure: derived from the runes, the selection and the
 * candidates, so the guide panel, the circle and the click handling agree.
 */
import type { RuneRegistry, TargetRune, VerbRune } from '../data/runes';
import type { Candidates } from '../engine/targeting';
import type { Encounter } from '../engine/types';
import type { Targeting } from './targeting';

export type StepKey = 'verb' | 'what' | 'where' | 'ward' | 'ready';

export interface Step {
  key: StepKey;
  label: string;
  /** What was chosen, once it has been. */
  value: string | null;
  done: boolean;
  optional: boolean;
}

export interface Steps {
  steps: Step[];
  /** The first step still to do (or 'ready'). */
  current: StepKey;
  /** One line telling the player what to click now. */
  prompt: string;
  /** The verb's word, for "click what to push". */
  verb: string | null;
  /** How the destination works: a throw must have one, a lift may, the air needs a spot. */
  where: 'throw' | 'hold' | 'air' | null;
}

export interface StepInput {
  runes: readonly string[];
  registry: RuneRegistry;
  targeting: Targeting;
  cands: Candidates;
  state: Encounter;
  /** Ward type chosen for `block`. */
  wardChosen: boolean;
  name(id: string): string;
}

export function castSteps(i: StepInput): Steps {
  const defs = i.runes.map((id) => i.registry.get(id)).filter((d) => !!d);
  const verbs = defs.filter((d): d is VerbRune => d.type === 'verb');
  const target = defs.find((d): d is TargetRune => d.type === 'target') ?? null;
  if (verbs.length === 0) {
    return {
      steps: [{ key: 'verb', label: 'Pick a verb', value: null, done: false, optional: false }],
      current: 'verb',
      prompt: 'Pick a verb on the circle, or click the ground to walk.',
      verb: null,
      where: null,
    };
  }
  const verb = verbs[0]!.word;
  const verbStep: Step = { key: 'verb', label: 'Verb', value: verbs.map((v) => v.word).join(' then '), done: true, optional: false };

  // A ward: no target, no destination; just its kind.
  if (verbs.some((v) => v.noTarget === 'ward')) {
    const ward: Step = { key: 'ward', label: 'Kind of ward', value: i.wardChosen ? 'chosen' : null, done: i.wardChosen, optional: false };
    return finish([verbStep, ward], verb, null, i.wardChosen ? 'Space to cast.' : 'Choose what the ward stops: object, heat or body.');
  }

  const isAir = target?.matches.includes('air') ?? false;
  const isFire = target?.matches.includes('fire') ?? false;
  const airPush = !target && verbs.some((v) => v.noTarget === 'air');
  const throws = verbs.some((v) => v.costModel === 'kinetic');
  const lifts = verbs.some((v) => v.costModel === 'lift');
  const picked = i.targeting.targetIds;
  const tree = picked.some((id) => !!i.state.objects.find((o) => o.id === id)?.fallLength);
  const whereKind: Steps['where'] = isAir || (airPush && picked.length === 0) ? 'air'
    : target && !isFire && throws && !tree ? 'throw'
    : target && !isFire && lifts ? 'hold'
    : null;

  // What: the thing the spell acts on.
  let what: Step | null = null;
  if (!isAir) {
    const named = picked.length === 1 ? i.name(picked[0]!) : picked.length > 1 ? `${picked.length} things` : null;
    const broad = target && picked.length === 0 && whereKind !== 'throw' ? `every ${target.word} in range (${i.cands.targets.length})` : null;
    const air = airPush && picked.length === 0 && (i.targeting.at || i.targeting.aimAt) ? 'the air' : null;
    const value = named ?? air ?? broad;
    what = { key: 'what', label: `What to ${verb}`, value, done: value !== null, optional: false };
  }

  // Where: a throw must land somewhere; a lift may hang over a spot; the air is a spot.
  let where: Step | null = null;
  if (whereKind) {
    const aim = i.targeting.aimAt ? i.name(i.targeting.aimAt) : i.targeting.at ? 'that spot' : null;
    const label = whereKind === 'throw' ? 'Where it goes' : whereKind === 'hold' ? 'Where to hold it' : 'Where';
    where = { key: 'where', label, value: aim, done: aim !== null, optional: whereKind === 'hold' };
  }

  const steps = [verbStep, ...(what ? [what] : []), ...(where ? [where] : [])];
  const next = steps.find((s) => !s.done && !s.optional);
  const prompt = !next
    ? where && !where.done ? `Space to ${verb} it here, or click a spot to hold it over.` : 'Space to cast.'
    : next.key === 'what'
      ? airPush ? `Click what to ${verb}, or a spot or mage to gust the air at.` : `Click what to ${verb}.`
      : whereKind === 'throw' ? 'Click where it goes: a mage, or any spot.'
      : 'Click a spot on the ground.';
  return finish(steps, verb, whereKind, prompt);
}

function finish(steps: Step[], verb: string | null, where: Steps['where'], prompt: string): Steps {
  const next = steps.find((s) => !s.done && !s.optional);
  return { steps, current: next?.key ?? 'ready', prompt, verb, where };
}
