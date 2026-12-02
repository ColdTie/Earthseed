import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, Threat, Vec2, VerbRune } from './types';
import { parseSpell, spellLabel, type ParsedSpell } from './parser';
import { bindTargets, boundId, type Bound } from './binding';
import { findPosition, powerValue, priceSpell, toppleCost, verbPhysics, type SpellPrice } from './cost';
import { gain, spend } from './energy';
import { quickRecoveryRefund } from './passives';
import { kineticCost, phaseAt, slideDistance, thermalCost } from './physics';
import { resolveHit } from './wards';
import { article, kj, log, newId } from './log';
import { beginEvents, inRiver, objectName, recordEvent, riverPlunge, standingOnIce, syncWorn, takeEvents, type CastEvent } from './hazards';
import { distanceToSegment, unit } from './geometry';

export type CastResult = { ok: true; price: SpellPrice; refund: number; events: CastEvent[] } | { ok: false; error: string };

/**
 * Cast a spell for `caster`, mutating `state`. Overcasting is allowed:
 * the spell always resolves, and the caster may collapse afterwards.
 */
export function castSpell(
  state: Encounter,
  caster: Caster,
  runes: readonly string[],
  params: CastParams,
  registry: RuneRegistry = RUNE_REGISTRY,
): CastResult {
  const parsed = parseSpell(runes, registry);
  if (!parsed.ok) return { ok: false, error: `Grammar: ${parsed.errors.map((e) => e.code).join(', ')}` };
  const spell = parsed.spell;

  const bound = bindTargets(state, caster, spell, params.targetIds);
  if (!bound.ok) return { ok: false, error: bound.error };

  const checked = checkParams(state, caster, spell, params);
  if (checked) return { ok: false, error: checked };

  const price = priceSpell(state, caster, spell, bound.targets, params);
  const label = spellLabel(spell);

  // Pay: in full, or the first instalment for `slowly`.
  if (price.spread) {
    spend(caster, price.spread.perTurn);
    if (price.spread.turns > 1) {
      caster.installments.push({
        id: newId(state, 'pay'),
        label,
        perTurn: price.spread.perTurn,
        turnsLeft: price.spread.turns - 1,
      });
    }
  } else {
    spend(caster, price.total);
  }
  log(state, caster.id, `${caster.name} casts "${label}" for ${kj(price.total)}${price.spread ? ` over ${price.spread.turns} turns` : ''}.`);

  // Quick Recovery looks at the full cost at cast time.
  let refund = 0;
  if (caster.energy > 0) {
    refund = gain(caster, quickRecoveryRefund(caster, price.total));
    if (refund > 0) log(state, caster.id, `Quick Recovery returns ${kj(refund)}.`);
  }

  beginEvents(state);
  applyEffects(state, caster, spell, bound.targets, params, price, label);
  syncWorn(state);
  return { ok: true, price, refund, events: takeEvents(state) };
}

function checkParams(state: Encounter, caster: Caster, spell: ParsedSpell, params: CastParams): string | null {
  if (!spell.target) {
    if (spell.verbs.some((v) => v.noTarget === 'air')) {
      if (!params.aimAt) return 'Pushing the air needs something to aim at.';
      if (!findPosition(state, params.aimAt)) return `Unknown aim ${params.aimAt}.`;
    }
    if (spell.verbs.some((v) => v.noTarget === 'ward') && !params.wardType) return 'Choose a ward type.';
  }
  if (params.aimAt && params.aimAt === caster.id) return 'A caster cannot aim at themselves.';
  return null;
}

function applyEffects(
  state: Encounter,
  caster: Caster,
  spell: ParsedSpell,
  targets: readonly Bound[],
  params: CastParams,
  price: SpellPrice,
  label: string,
): void {
  for (const verb of spell.verbs) {
    if (!spell.target) {
      if (verb.noTarget === 'ward' && params.wardType) {
        const pool = powerValue(verb, params.power);
        caster.wards.push({ id: newId(state, 'ward'), type: params.wardType, pool, source: { kind: 'caster' }, broken: false });
        log(state, caster.id, `${caster.name} raises ${article(params.wardType)} ${params.wardType} ward (${kj(pool)}).`);
      } else if (verb.noTarget === 'air' && params.aimAt) {
        airPush(state, caster, verb, params);
      }
      continue;
    }
    for (const target of targets) {
      if (target.kind === 'caster') onCaster(state, caster, verb, target.caster, params);
      else onObject(state, caster, verb, target, params);
    }
  }

  // Held spells: one sustained entry per spell, upkeep from the lift lines.
  const liftVerbs = spell.verbs.filter((v) => v.sustained).map((v) => v.id);
  const liftTotal = price.lines.filter((l) => liftVerbs.includes(l.verb)).reduce((s, l) => s + l.total, 0);
  const held = targets.filter((t) => t.kind === 'object' && t.object.heldBy === caster.id).map(boundId);
  if (liftTotal > 0 && held.length > 0) {
    caster.sustained.push({ id: newId(state, 'hold'), label, targetIds: held, upkeep: liftTotal * TUNING.spells.sustainUpkeepShare });
  }
}

function onObject(state: Encounter, caster: Caster, verb: VerbRune, target: Bound & { kind: 'object' }, params: CastParams): void {
  const o = target.object;
  const name = objectName(o);
  const value = powerValue(verb, params.power);
  switch (verb.costModel) {
    case 'lift':
      o.height = value;
      o.heldBy = caster.id;
      log(state, caster.id, `The ${name} rises ${value.toFixed(1)} m.`);
      break;
    case 'kinetic': {
      if (o.fallLength) {
        topple(state, caster, o, params);
        break;
      }
      releaseHold(state, o.id);
      o.height = 0;
      o.heldBy = null;
      const victim = params.aimAt ? state.casters.find((c) => c.id === params.aimAt) : undefined;
      if (victim) {
        o.position = { ...victim.position };
        hit(state, victim, 'object', kineticCost(o.mass, value), `The ${name}`);
      } else {
        o.speed = value;
        log(state, caster.id, `The ${name} is flung at ${value.toFixed(0)} m/s.`);
      }
      break;
    }
    case 'thermal': {
      const material = MATERIALS[o.material];
      const before = material ? phaseAt(material, o.temperature) : null;
      const t0 = o.temperature;
      o.temperature += (verb.heatSign ?? 1) * value;
      const after = material ? phaseAt(material, o.temperature) : null;
      const change = before !== after && after
        ? o.kind === 'water' && after === 'solid' ? ' and freezes solid' : after === 'solid' ? ' and turns solid' : after === 'liquid' ? ' and melts' : ' and boils away'
        : '';
      log(state, caster.id, `The ${name} is now ${o.temperature.toFixed(0)} °C${change}.`);
      if (material?.ignitionPoint !== undefined) {
        if (!o.burning && o.temperature >= material.ignitionPoint) {
          o.burning = TUNING.world.fireRounds;
          recordEvent(state, { type: 'ignite', id: o.id });
          log(state, caster.id, `The ${name} catches fire!`);
        } else if (o.burning && o.temperature < material.ignitionPoint) {
          o.burning = 0;
          log(state, caster.id, `The fire on the ${name} goes out.`);
        }
      }
      if (o.wornBy && material) wornHeat(state, o, t0);
      break;
    }
    case 'stop':
      o.speed = 0;
      log(state, caster.id, `The ${name} stops.`);
      break;
    case 'ward':
      break;
  }
}

/** A heated or chilled worn item: one elemental hit on its wearer (spec 4.4). */
function wornHeat(state: Encounter, o: Encounter['objects'][number], before: number): void {
  const wearer = state.casters.find((c) => c.id === o.wornBy);
  const material = MATERIALS[o.material];
  if (!wearer || !material) return;
  const body = TUNING.world.bodyTemperature;
  if (Math.abs(o.temperature - body) <= Math.abs(before - body)) return; // no worse than it was
  const energy = thermalCost(material, o.mass, body, o.temperature) * TUNING.world.wornHeatShare;
  hit(state, wearer, 'elemental', energy, `The ${o.temperature > body ? 'searing' : 'freezing'} ${objectName(o)}`);
  // The wearer tears it away from the skin and it settles back to body heat: one hit per spell, never a build-up.
  o.temperature = body;
}

/** Push a standing tree over: it falls away from the caster (or toward the aim) and hits whoever is in the way. */
function topple(state: Encounter, caster: Caster, o: Encounter['objects'][number], params: CastParams): void {
  const length = o.fallLength ?? 0;
  const aim = params.aimAt ? state.casters.find((c) => c.id === params.aimAt) : undefined;
  const toward = aim ? aim.position : { x: 2 * o.position.x - caster.position.x, y: 2 * o.position.y - caster.position.y };
  const dir = unit(toward.x - o.position.x, toward.y - o.position.y);
  const base = { ...o.position };
  const tip = { x: base.x + dir.x * length, y: base.y + dir.y * length };
  log(state, caster.id, `The ${objectName(o)} topples!`);
  recordEvent(state, { type: 'topple', id: o.id, base, direction: dir });
  for (const c of state.casters) {
    if (c.knockedOut || c.id === caster.id) continue;
    if (distanceToSegment(c.position, base, tip) <= TUNING.world.toppleHitRadius) {
      hit(state, c, 'object', toppleCost(o.mass, length), `The falling ${objectName(o)}`);
    }
  }
  o.kind = 'log';
  o.name = `fallen ${objectName(o).replace(/^dead /, '')}`;
  o.fallLength = undefined;
  o.position = { x: base.x + (dir.x * length) / 2, y: base.y + (dir.y * length) / 2 };
}

/** A spell cast directly on another caster: their wards get a say first. */
function onCaster(state: Encounter, caster: Caster, verb: VerbRune, victim: Caster, params: CastParams): void {
  const physics = verbPhysics(verb, { kind: 'caster', caster: victim }, params.power, new Map());
  const through = hit(state, victim, verb.onCaster, physics, `"${verb.word}"`);
  if (through > 0 && verb.costModel === 'kinetic') shove(state, victim, caster.position, through);
}

/** Untargeted push: moves air at the aim. No ward stops air. */
function airPush(state: Encounter, caster: Caster, verb: VerbRune, params: CastParams): void {
  const victim = state.casters.find((c) => c.id === params.aimAt);
  if (!victim) {
    log(state, caster.id, `A gust of wind rushes toward ${params.aimAt}.`);
    return;
  }
  const speed = powerValue(verb, params.power);
  const airEnergy = 0.5 * TUNING.physics.airDensity * TUNING.physics.airPushVolume * speed * speed;
  const delivered = airEnergy * TUNING.physics.airCoupling;
  const through = hit(state, victim, 'air', delivered, 'a wall of air', false);
  shove(state, victim, caster.position, through);
}

/** Resolve a hit against wards; damage that gets through drains energy (unless it is only a shove). */
function hit(state: Encounter, victim: Caster, threat: Threat, energy: number, what: string, drains = true): number {
  const out = resolveHit(victim, threat, energy);
  const parts: string[] = [];
  if (out.absorbedByPool + out.paidBySource > 0) parts.push(`wards absorb ${kj(out.absorbedByPool + out.paidBySource)}`);
  if (out.broken.length > 0) parts.push(`${out.broken.length} ward${out.broken.length > 1 ? 's' : ''} break`);
  if (out.through > 0 && drains && threat !== 'body') {
    const loss = out.through * TUNING.hits.energyFactor;
    spend(victim, loss);
    parts.push(`${victim.name} loses ${kj(loss)}`);
  }
  log(state, victim.id, `${what} hits ${victim.name}${parts.length ? `: ${parts.join(', ')}` : ''}.`);
  return out.through;
}

/** Slide a caster directly away from `from` using `energy` joules. Ice slides farther; the river may take them. */
function shove(state: Encounter, victim: Caster, from: Vec2, energy: number): void {
  const icy = standingOnIce(state, victim.position);
  const d = slideDistance(energy, TUNING.physics.casterMass, icy ? TUNING.world.iceFriction : TUNING.physics.groundFriction);
  if (d <= 0) return;
  const dir = unit(victim.position.x - from.x, victim.position.y - from.y);
  victim.position = { x: victim.position.x + dir.x * d, y: victim.position.y + dir.y * d };
  log(state, victim.id, `${victim.name} slides ${d.toFixed(1)} m${icy ? ' across the ice' : ''}.`);
  syncWorn(state);
  if (inRiver(state, victim.position)) riverPlunge(state, victim, dir);
}

function releaseHold(state: Encounter, objectId: string): void {
  for (const c of state.casters) {
    c.sustained = c.sustained.filter((s) => {
      if (!s.targetIds.includes(objectId)) return true;
      s.targetIds = s.targetIds.filter((id) => id !== objectId);
      return s.targetIds.length > 0;
    });
  }
}

/** Let go of a held spell: objects drop, upkeep stops. */
export function releaseSustained(state: Encounter, caster: Caster, sustainedId: string): boolean {
  const s = caster.sustained.find((x) => x.id === sustainedId);
  if (!s) return false;
  for (const id of s.targetIds) {
    const o = state.objects.find((x) => x.id === id);
    if (o && o.heldBy === caster.id) {
      o.height = 0;
      o.heldBy = null;
    }
  }
  caster.sustained = caster.sustained.filter((x) => x.id !== sustainedId);
  log(state, caster.id, `${caster.name} releases "${s.label}".`);
  return true;
}
