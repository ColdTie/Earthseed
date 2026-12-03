import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, Threat, Vec2, VerbRune } from './types';
import { parseSpell, spellLabel, type ParsedSpell } from './parser';
import { aimPoint, areaScale, bindTargets, boundId, isFireRune, type Bound } from './binding';
import { findPosition, onBody, powerValue, priceSpell, toppleCost, verbPhysics, type SpellPrice } from './cost';
import { addCloud, blowClouds, canSee, clearClouds } from './clouds';
import { douse, extinguish, fanFlames, flare, ignite, isBurning } from './fire';
import { drawFuel, fuelSource } from './fuel';
import { gain, spend } from './energy';
import { quickRecoveryRefund } from './passives';
import { kineticCost, liftCost, phaseAt, slideDistance, thermalCost } from './physics';
import { resolveHit, resolveWards } from './wards';
import { article, vael, log, newId } from './log';
import { addHarm, beginEvents, bridgeIntact, hasEvents, inRiver, onBridge, isFrozen, objectName, peekEvents, recordEvent, riverPlunge, standingOnIce, syncWorn, takeEvents, type CastEvent } from './hazards';
import { distanceToSegment, unit } from './geometry';

/** `bodyPaid`: what the caster paid now (less than the price when a fire paid part). */
export type CastResult = { ok: true; price: SpellPrice; refund: number; events: CastEvent[]; bodyPaid: number } | { ok: false; error: string };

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

  const bound = bindTargets(state, caster, spell, params.targetIds, params);
  if (!bound.ok) return { ok: false, error: bound.error };

  const checked = checkParams(state, caster, spell, params);
  if (checked) return { ok: false, error: checked };

  const price = priceSpell(state, caster, spell, bound.targets, params);
  const label = spellLabel(spell);

  // `fuel`: a fire pays first, the caster the rest.
  const fueled = spell.modifiers.some((m) => m.effect === 'fuel');
  const source = fueled ? fuelSource(state, caster, params, bound.targets) : null;
  if (fueled && price.spread) return { ok: false, error: 'A fire pays at once: "fuel" and "slowly" cannot be combined.' };
  if (fueled && !source) return { ok: false, error: 'No fire in reach to draw from.' };

  const own = !hasEvents(state);
  if (own) beginEvents(state);
  const mark = peekEvents(state).length;

  // Pay: in full, or the first instalment for `slowly`.
  let bodyPaid = price.total;
  if (source) {
    log(state, caster.id, `${caster.name} casts "${label}" for ${vael(price.total)}.`);
    bodyPaid = price.total - drawFuel(state, caster, source, price.total);
    spend(caster, bodyPaid);
  } else if (price.spread) {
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
  if (!source) log(state, caster.id, `${caster.name} casts "${label}" for ${vael(price.total)}${price.spread ? ` over ${price.spread.turns} turns` : ''}.`);

  // Quick Recovery looks at what the body paid at cast time.
  let refund = 0;
  if (caster.energy > 0 && bodyPaid > 0) {
    refund = gain(caster, quickRecoveryRefund(caster, bodyPaid));
    if (refund > 0) log(state, caster.id, `Quick Recovery returns ${vael(refund)}.`);
  }

  applyEffects(state, caster, spell, bound.targets, params, price, label);
  syncWorn(state);
  const events = peekEvents(state).slice(mark);
  if (own) takeEvents(state);
  return { ok: true, price, refund, events, bodyPaid };
}

function checkParams(state: Encounter, caster: Caster, spell: ParsedSpell, params: CastParams): string | null {
  if (!spell.target) {
    if (spell.verbs.some((v) => v.noTarget === 'air')) {
      if (!params.aimAt && !params.at) return 'Pushing the air needs something to aim at.';
      if (params.aimAt && !findPosition(state, params.aimAt)) return `Unknown aim ${params.aimAt}.`;
    }
    if (spell.verbs.some((v) => v.noTarget === 'ward') && !params.wardType) return 'Choose a ward type.';
  }
  if (params.aimAt && params.aimAt === caster.id) return 'A caster cannot aim at themselves.';
  if (params.aimAt) {
    const p = findPosition(state, params.aimAt);
    if (p && !canSee(state, caster.position, p, params.aimAt)) return "You can't see where you're aiming: it is hidden in a cloud.";
  }
  if (params.at && !canSee(state, caster.position, params.at)) return "You can't see that spot: it is hidden in a cloud.";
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
        log(state, caster.id, `${caster.name} raises ${article(params.wardType)} ${params.wardType} ward (${vael(pool)}).`);
      } else if (verb.noTarget === 'air' && (params.aimAt || params.at)) {
        airPush(state, caster, verb, params, areaScale(spell));
      }
      continue;
    }
    const fire = isFireRune(spell.target);
    for (const target of targets) {
      if (target.kind === 'caster') onCaster(state, caster, verb, target.caster, params);
      else if (target.kind === 'point') onAir(state, caster, verb, target.at, params, areaScale(spell));
      else if (fire) onFire(state, caster, verb, target.object, params, areaScale(spell));
      else onObject(state, caster, verb, target, params);
    }
  }

  // Held spells: one sustained entry per spell, upkeep from the lift lines.
  const liftVerbs = spell.verbs.filter((v) => v.sustained).map((v) => v.id);
  const liftTotal = price.lines.filter((l) => liftVerbs.includes(l.verb)).reduce((s, l) => s + l.total, 0);
  const held = targets.filter((t) => t.kind === 'object' && t.object.heldBy === caster.id).map(boundId);
  if (liftTotal > 0 && held.length > 0) {
    caster.sustained.push({ id: newId(state, 'hold'), label, targetIds: held, upkeep: liftTotal * TUNING.spells.sustainUpkeepShare, ...(state.rules.strain ? { fresh: true } : {}) });
  }
}

function onObject(state: Encounter, caster: Caster, verb: VerbRune, target: Bound & { kind: 'object' }, params: CastParams): void {
  const o = target.object;
  const name = objectName(o);
  const value = powerValue(verb, params.power);
  switch (verb.costModel) {
    case 'lift': {
      // Held over a mage or a spot, if aimed; otherwise straight up where it lies.
      const over = params.aimAt || params.at ? aimPoint(state, params) : null;
      if (over) o.position = { ...over };
      o.height = value;
      o.heldBy = caster.id;
      const who = params.aimAt ? state.casters.find((c) => c.id === params.aimAt) : undefined;
      log(state, caster.id, `The ${name} rises ${value.toFixed(1)} m${who ? ` and hangs over ${who.name}` : over ? ' and hangs over the spot' : ''}.`);
      break;
    }
    case 'kinetic': {
      if (o.fallLength) {
        topple(state, caster, o, params);
        break;
      }
      releaseHold(state, o.id);
      o.height = 0;
      o.heldBy = null;
      const victim = params.aimAt ? state.casters.find((c) => c.id === params.aimAt) : undefined;
      const from = { ...o.position };
      if (victim) {
        o.position = landBeside(o, victim.position);
        const landed = { ...o.position };
        const through = hit(state, caster, victim, 'object', kineticCost(o.mass, value), `The ${name}`);
        if (o.kind === 'water') {
          if (through > 0) soak(state, victim);
          douse(state, victim.position, TUNING.reactions.splashRadius * 0.5);
        }
        recordEvent(state, { type: 'land', id: o.id, from, to: landed, short: false });
        if (o.home) o.position = { ...o.home };
      } else if (params.at) {
        throwTo(state, caster, o, params.at, value);
      } else {
        o.speed = value;
        log(state, caster.id, `The ${name} is flung at ${value.toFixed(0)} m/s.`);
      }
      break;
    }
    case 'thermal': {
      const material = MATERIALS[o.material];
      const before = material ? phaseAt(material, o.temperature) : null;
      const wasFrozen = isFrozen(o);
      o.temperature += (verb.heatSign ?? 1) * value;
      if (o.river && isFrozen(o) && !wasFrozen) {
        log(state, caster.id, `The river freezes into a strip of ice you could walk across.`);
      }
      const after = material ? phaseAt(material, o.temperature) : null;
      const change = before !== after && after
        ? o.kind === 'water' && after === 'solid' ? ' and freezes solid' : after === 'solid' ? ' and turns solid' : after === 'liquid' ? ' and melts' : ' and boils away'
        : '';
      if (!(o.river && isFrozen(o) && !wasFrozen)) log(state, caster.id, `The ${name} is now ${o.temperature.toFixed(0)} °C${change}.`);
      if (material?.ignitionPoint !== undefined) {
        if (!o.burning && o.temperature >= material.ignitionPoint) {
          if (ignite(state, o, caster.id)) log(state, caster.id, `The ${name} catches fire!`);
          else {
            o.temperature = Math.min(o.temperature, TUNING.reactions.sprayTemp);
            log(state, caster.id, `The ${name} hisses under the falling spray and won't catch.`);
          }
        } else if (o.burning && o.temperature < material.ignitionPoint) {
          extinguish(state, o);
          log(state, caster.id, `The fire on the ${name} goes out.`);
        }
      }
      if (o.kind === 'water' && !o.wornBy) waterAfterHeat(state, caster, o, wasFrozen);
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

/** Hot water steams; river ice that thaws drops whoever stands on it into the water. */
function waterAfterHeat(state: Encounter, caster: Caster, o: Encounter['objects'][number], wasFrozen: boolean): void {
  const R = TUNING.reactions;
  if (o.temperature >= R.steamTemp && !state.clouds.some((c) => c.kind === 'steam' && c.sourceId === o.id)) {
    const mass = o.thermalMass ?? o.mass;
    const radius = Math.min(R.steamRadiusMax, R.steamRadiusBase + mass * R.steamRadiusPerKg);
    addCloud(state, 'steam', o.position, radius, R.steamRounds, o.id);
    log(state, caster.id, `The ${objectName(o)} boils and a cloud of steam rises.`);
  }
  if (o.river && wasFrozen && !isFrozen(o)) {
    log(state, caster.id, `The river ice melts.`);
    for (const c of state.casters) {
      if (c.knockedOut) continue;
      if (Math.hypot(c.position.x - o.position.x, c.position.y - o.position.y) > (o.radius ?? 0)) continue;
      if (!inRiver(state, c.position)) continue;
      const d = unit(c.position.x - caster.position.x, c.position.y - caster.position.y);
      riverPlunge(state, c, d, caster.side);
    }
  }
}

/** The air at a spot: a gust, fog, a clearing updraft, or a smothering stillness. */
function onAir(state: Encounter, caster: Caster, verb: VerbRune, at: Vec2, params: CastParams, scale: number): void {
  const R = TUNING.reactions;
  const value = powerValue(verb, params.power);
  switch (verb.costModel) {
    case 'kinetic':
      gust(state, caster, at, value, scale, params.aimAt ? state.casters.find((c) => c.id === params.aimAt) ?? null : null);
      break;
    case 'thermal':
      if ((verb.heatSign ?? 1) < 0) {
        const rounds = Math.max(1, Math.round(R.fogRoundsBase + value * R.fogRoundsPerDegree));
        addCloud(state, 'fog', at, R.fogRadius * scale, rounds);
        log(state, caster.id, `The air chills and a bank of fog rolls in.`);
      } else {
        const n = clearClouds(state, at, R.clearRadius * scale);
        log(state, caster.id, n > 0 ? `Warm air rises and the cloud${n > 1 ? 's' : ''} burn${n > 1 ? '' : 's'} away.` : 'Warm air rises.');
      }
      break;
    case 'lift': {
      const n = clearClouds(state, at, R.clearRadius * scale);
      log(state, caster.id, n > 0 ? `An updraft lifts the cloud${n > 1 ? 's' : ''} away.` : 'An updraft rushes upward.');
      break;
    }
    case 'stop': {
      const out = douse(state, at, R.clearRadius * scale);
      log(state, caster.id, out.length > 0 ? `The air goes still and ${out.length} fire${out.length > 1 ? 's' : ''} gutter${out.length > 1 ? '' : 's'} out.` : 'The air goes still.');
      break;
    }
    case 'ward':
      break;
  }
}

/** A fire: cool it, smother it, fan it along, or make it flare. */
function onFire(state: Encounter, caster: Caster, verb: VerbRune, o: Encounter['objects'][number], params: CastParams, scale: number): void {
  if (!isBurning(o)) return;
  const R = TUNING.reactions;
  const name = objectName(o);
  const value = powerValue(verb, params.power);
  switch (verb.costModel) {
    case 'thermal': {
      if ((verb.heatSign ?? 1) < 0) {
        o.temperature -= value;
        const point = MATERIALS[o.material]?.ignitionPoint ?? 0;
        if (o.temperature < point) {
          extinguish(state, o);
          log(state, caster.id, `The fire on the ${name} goes out.`);
        } else {
          log(state, caster.id, `The fire on the ${name} dims but keeps burning.`);
        }
      } else {
        o.temperature += value;
        const lit = flare(state, o, caster.id);
        log(state, caster.id, `The fire on the ${name} flares${lit.length ? ` and leaps to ${lit.length} more` : ''}.`);
      }
      break;
    }
    case 'kinetic': {
      const aim = aimPoint(state, params);
      const dir = aim ? unit(aim.x - o.position.x, aim.y - o.position.y) : unit(o.position.x - caster.position.x, o.position.y - caster.position.y);
      const lit = fanFlames(state, o.position, dir, 0.01, R.gustHalfWidth * scale, caster.id);
      log(state, caster.id, lit.length ? `The flames on the ${name} are driven on and ${lit.length} more catch.` : `The flames on the ${name} gutter in the wind.`);
      break;
    }
    case 'stop':
      extinguish(state, o);
      log(state, caster.id, `The fire on the ${name} is smothered.`);
      break;
    case 'lift':
    case 'ward':
      break;
  }
}

/**
 * Moving air from the caster toward `at`: shoves the aimed mage, blows clouds along,
 * and carries flames downwind when it is strong enough.
 */
function gust(state: Encounter, caster: Caster, at: Vec2, speed: number, scale: number, victim: Caster | null): void {
  const R = TUNING.reactions;
  const dir = unit(at.x - caster.position.x, at.y - caster.position.y);
  const length = Math.hypot(at.x - caster.position.x, at.y - caster.position.y) + R.gustOvershoot;
  const halfWidth = R.gustHalfWidth * scale;
  const moved = blowClouds(state, caster.position, dir, length, halfWidth, R.gustCloudShift);
  const lit = speed >= R.gustMinSpeed ? fanFlames(state, caster.position, dir, length, halfWidth, caster.id) : [];
  const parts = [moved ? 'the clouds scatter' : '', lit.length ? `the wind carries the fire to ${lit.length} more` : ''].filter(Boolean);
  log(state, caster.id, `A gust rushes across the field${parts.length ? `: ${parts.join(', ')}` : ''}.`);
  if (victim) {
    const airEnergy = 0.5 * TUNING.physics.airDensity * TUNING.physics.airPushVolume * scale * speed * speed;
    const through = hit(state, caster, victim, 'air', airEnergy * TUNING.physics.airCoupling, 'a wall of air', false);
    shove(state, victim, caster.position, through, caster);
  }
}

/**
 * Throw a thing at a spot. It flies as far as its speed carries it (best angle: v²/g)
 * and comes down there. Water splashes: it soaks whoever is close and puts out fires;
 * river water flows back home. Anything else lands, beside a mage rather than inside one.
 */
function throwTo(state: Encounter, caster: Caster, o: Encounter['objects'][number], at: Vec2, speed: number): void {
  const from = { ...o.position };
  const d = Math.hypot(at.x - from.x, at.y - from.y);
  const reach = (speed * speed) / TUNING.physics.gravity;
  const short = d > reach;
  const k = short && d > 0 ? reach / d : 1;
  let to = { x: from.x + (at.x - from.x) * k, y: from.y + (at.y - from.y) * k };
  const name = objectName(o);
  const where = landingName(state, to);
  if (o.kind === 'water') {
    recordEvent(state, { type: 'land', id: o.id, from, to, short });
    const R = TUNING.reactions;
    for (const c of state.casters) {
      if (c.knockedOut || Math.hypot(c.position.x - to.x, c.position.y - to.y) > R.splashRadius * 0.5) continue;
      soak(state, c);
    }
    const out = douse(state, to, R.splashRadius);
    const firesOut = out.length ? ` and puts out ${out.length === 1 ? `the fire on the ${objectName(state.objects.find((x) => x.id === out[0])!)}` : `${out.length} fires`}` : '';
    log(state, caster.id, `The ${name} ${short ? 'falls short and splashes down' : 'splashes down'} ${where}${firesOut}.`);
    o.position = o.home ? { ...o.home } : to;
    o.speed = 0;
    return;
  }
  const crowd = state.casters.find((c) => !c.knockedOut && Math.hypot(c.position.x - to.x, c.position.y - to.y) < TUNING.movement.bodyRadius + (o.radius ?? 0));
  if (crowd) to = landBeside({ ...o, position: from }, crowd.position);
  recordEvent(state, { type: 'land', id: o.id, from, to, short });
  o.position = to;
  o.speed = 0;
  log(state, caster.id, `The ${name} ${short ? 'falls short and lands' : 'lands'} ${where}.`);
}

/** "on the wooden bridge", "in the river", "on the ground". */
function landingName(state: Encounter, p: Vec2): string {
  const b = state.river?.bridge;
  if (b && bridgeIntact(state) && onBridge(state, p)) return `on the ${objectName(state.objects.find((o) => o.id === b.id)!)}`;
  if (inRiver(state, p)) return 'in the river';
  return 'on the ground';
}

/** Where a thrown thing comes to rest after hitting a mage: at their feet, on the side it came from, not inside them. */
export function landBeside(o: Encounter['objects'][number], target: Vec2): Vec2 {
  const gap = TUNING.movement.bodyRadius + (o.radius ?? 0);
  const d = Math.hypot(o.position.x - target.x, o.position.y - target.y);
  const dir = d > 1e-6 ? { x: (o.position.x - target.x) / d, y: (o.position.y - target.y) / d } : { x: 1, y: 0 };
  return { x: target.x + dir.x * gap, y: target.y + dir.y * gap };
}

/** Soaked: wet through, wasteful and slow for a turn. */
function soak(state: Encounter, c: Caster): void {
  c.soakedTurns = Math.max(c.soakedTurns, TUNING.world.soakedTurns);
  log(state, c.id, `${c.name} is soaked through.`);
}

/**
 * A held thing falls: it lands on whoever is under it. No ward is written against
 * falling things. Water soaks them and puts out fires; river water flows back home.
 */
export function dropObject(state: Encounter, o: Encounter['objects'][number], by: Caster | null): void {
  const h = o.height;
  o.height = 0;
  o.heldBy = null;
  if (h <= 0) return;
  const R = TUNING.reactions;
  const at = { ...o.position };
  recordEvent(state, { type: 'drop', id: o.id, at });
  const impact = liftCost(o.mass, h);
  for (const c of state.casters) {
    if (c.knockedOut) continue;
    if (Math.hypot(c.position.x - at.x, c.position.y - at.y) > R.dropRadius + (o.kind === 'water' ? 0 : (o.radius ?? 0) * 0.5)) continue;
    hit(state, by, c, 'falling', impact, `The falling ${objectName(o)}`, true, state.rules.fallFactor);
    if (o.kind === 'water') soak(state, c);
  }
  if (o.kind === 'water') {
    const out = douse(state, at, R.splashRadius);
    log(state, by?.id ?? null, `The ${objectName(o)} crashes down${out.length ? ` and puts out ${out.length} fire${out.length > 1 ? 's' : ''}` : ''}.`);
  } else {
    log(state, by?.id ?? null, `The ${objectName(o)} drops.`);
  }
  if (o.home) o.position = { ...o.home };
}

/** A sword strike: physical, close range; object wards stop it like a thrown rock. */
export function strike(state: Encounter, attacker: Caster, target: Caster): void {
  spend(attacker, TUNING.sword.cost);
  log(state, attacker.id, `${attacker.name} strikes ${target.name} with the sword.`);
  hit(state, attacker, target, 'object', TUNING.sword.damage, 'The blade');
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
      hit(state, caster, c, 'object', toppleCost(o.mass, length), `The falling ${objectName(o)}`);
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
  const through = hit(state, caster, victim, verb.onCaster, physics, `"${verb.word}"`);
  if (through > 0 && verb.costModel === 'kinetic') shove(state, victim, caster.position, through, caster);
}

/** Untargeted push: moves air at the aim. No ward stops air. */
function airPush(state: Encounter, caster: Caster, verb: VerbRune, params: CastParams, scale = 1): void {
  const victim = state.casters.find((c) => c.id === params.aimAt) ?? null;
  const at = aimPoint(state, params);
  if (!at) return;
  gust(state, caster, at, powerValue(verb, params.power), scale, victim);
}

/** Resolve a hit against wards; damage that gets through drains energy (unless it is only a shove). */
/**
 * Resolve a hit against wards. Damage (rocks, heat) is scaled to what the body would
 * suffer *before* the wards see it, so a ward wears down exactly as fast as its
 * wearer would. Shoves (body spells, air) stay in physical joules: they move, not hurt.
 */
function hit(state: Encounter, attacker: Caster | null, victim: Caster, threat: Threat, energy: number, what: string, drains = true, factor: number = TUNING.hits.energyFactor): number {
  const harms = drains && threat !== 'body' && threat !== 'air';
  // Harm goes through the same body curve as spell costs, so a spell and its hit weigh alike.
  const incoming = harms ? onBody(state, energy * factor) : energy;
  const before = victim.energy;
  const out = resolveHit(victim, threat, incoming);
  const parts: string[] = [];
  if (out.absorbedByPool + out.paidBySource > 0) parts.push(`wards absorb ${vael(out.absorbedByPool + out.paidBySource)}`);
  if (out.broken.length > 0) parts.push(`${out.broken.length} ward${out.broken.length > 1 ? 's' : ''} break`);
  if (out.through > 0 && harms) {
    spend(victim, out.through);
    parts.push(`${victim.name} loses ${vael(out.through)}`);
  }
  const energyLost = before - victim.energy; // what its source paid plus what got through
  addHarm(state, attacker?.side, victim, out.absorbedByPool + energyLost);
  if (out.absorbedByPool + energyLost > 0 || out.broken.length > 0) {
    recordEvent(state, { type: 'hit', id: victim.id, energy: energyLost, ward: out.absorbedByPool, broke: out.broken.length > 0 });
  }
  log(state, victim.id, `${what} hits ${victim.name}${parts.length ? `: ${parts.join(', ')}` : ''}.`);
  return out.through;
}

/** Slide a caster directly away from `from` using `energy` joules. Ice slides farther; the river may take them. */
function shove(state: Encounter, victim: Caster, from: Vec2, energy: number, by: Caster | null = null): void {
  const icy = standingOnIce(state, victim.position);
  const d = slideDistance(energy, TUNING.physics.casterMass, icy ? TUNING.world.iceFriction : TUNING.physics.groundFriction) * state.rules.shoveFactor;
  if (d <= 0) return;
  const dir = unit(victim.position.x - from.x, victim.position.y - from.y);
  victim.position = { x: victim.position.x + dir.x * d, y: victim.position.y + dir.y * d };
  log(state, victim.id, `${victim.name} slides ${d.toFixed(1)} m${icy ? ' across the ice' : ''}.`);
  syncWorn(state);
  if (inRiver(state, victim.position)) riverPlunge(state, victim, dir, by?.side ?? null);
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

/** Let go of a held spell: objects fall, upkeep stops. */
export function releaseSustained(state: Encounter, caster: Caster, sustainedId: string): boolean {
  const s = caster.sustained.find((x) => x.id === sustainedId);
  if (!s) return false;
  caster.sustained = caster.sustained.filter((x) => x.id !== sustainedId);
  log(state, caster.id, `${caster.name} releases "${s.label}".`);
  for (const id of s.targetIds) {
    const o = state.objects.find((x) => x.id === id);
    if (o && o.heldBy === caster.id) dropObject(state, o, caster);
  }
  return true;
}
