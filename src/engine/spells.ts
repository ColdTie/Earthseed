import { TUNING } from '../data/tuning';
import { RUNE_REGISTRY, type RuneRegistry } from '../data/runes';
import { MATERIALS } from '../data/materials';
import type { Caster, CastParams, Encounter, HitTag, Vec2, VerbRune, WardType, WorldObject } from './types';
import { parseSpell, spellLabel, type ParsedSpell } from './parser';
import { bindTargets, boundId, isAirTarget, type Bound } from './binding';
import { aimPosition, airVolume, findPosition, flowing, heatedMass, powerValue, priceSpell, toppleCost, verbPhysics, type SpellPrice } from './cost';
import { gain, spend } from './energy';
import { quickRecoveryRefund } from './passives';
import { distance, kineticCost, liftCost, phaseAt, slideDistance, thermalCost } from './physics';
import { resolveHit, resolveWards, wardRule, wardStops } from './wards';
import { WARDS } from '../data/wards';
import { article, vael, log, newId } from './log';
import { addHarm, beginEvents, hasEvents, inRiver, objectName, peekEvents, recordEvent, riverPlunge, standingOnIce, syncWorn, takeEvents, type CastEvent } from './hazards';
import { distanceToSegment, unit } from './geometry';
import { addCloud, extinguish, gustClouds, ignite, isWaterWall, setWind, standingOn, steamFrom, steerFire, surge, updateHotPlate, warmClouds } from './world';
import { isOffTile } from './knockout';
import { canSee, deadGroundProblem } from './world';
import { drawLife, drawMind, drawProblem } from './life';
import { knowsName, noteRules } from './scry';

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
  const touched = bound.targets.map((t) => (t.kind === 'caster' ? t.caster.position : t.object.position));
  const aim = params.aimPoint ?? (params.aimAt ? findPosition(state, params.aimAt) : null);
  const dead = deadGroundProblem(state, caster.position, runes, aim ? [...touched, aim] : touched);
  if (dead) return { ok: false, error: dead };

  const price = priceSpell(state, caster, spell, bound.targets, params);
  const label = spellLabel(spell);
  const source = params.drawFrom ? state.objects.find((o) => o.id === params.drawFrom) : undefined;
  const mind = params.drawFrom ? state.casters.find((c) => c.id === params.drawFrom) : undefined;
  if (params.drawFrom) {
    const problem = drawProblem(state, caster, params.drawFrom);
    if (problem) return { ok: false, error: problem };
  }

  const own = !hasEvents(state);
  if (own) beginEvents(state);
  const mark = peekEvents(state).length;

  // Pay: in full, or the first instalment for `slowly`. A life source pays first (spec 6), the body the rest.
  const due = price.spread ? price.spread.perTurn : price.total;
  const named = params.name?.trim();
  const called = named && named !== label ? `"${named}" (${label})` : `"${label}"`;
  log(state, caster.id, `${caster.name} casts ${called} for ${vael(price.total)}${price.spread ? ` over ${price.spread.turns} turns` : ''}.`);
  let drawn = 0;
  if (source) drawn = drawLife(state, caster, source, due).drawn;
  else if (mind) drawn = drawMind(state, caster, mind, due).drawn;
  spend(caster, due - drawn);
  if (price.spread && price.spread.turns > 1) {
    caster.installments.push({
      id: newId(state, 'pay'),
      label,
      perTurn: price.spread.perTurn,
      turnsLeft: price.spread.turns - 1,
    });
  }

  // Quick Recovery looks at what the body paid at cast time.
  let refund = 0;
  if (caster.energy > 0) {
    refund = gain(caster, quickRecoveryRefund(caster, price.total - drawn));
    if (refund > 0) log(state, caster.id, `Quick Recovery returns ${vael(refund)}.`);
  }

  if (counterSpell(state, caster, bound.targets, params, price, label)) {
    syncWorn(state);
    const events = peekEvents(state).slice(mark);
    if (own) takeEvents(state);
    return { ok: true, price, refund, events };
  }
  applyEffects(state, caster, spell, guardNear(state, caster, bound.targets, price), params, price, label);
  syncWorn(state);
  const events = peekEvents(state).slice(mark);
  if (own) takeEvents(state);
  return { ok: true, price, refund, events };
}

function checkParams(state: Encounter, caster: Caster, spell: ParsedSpell, params: CastParams): string | null {
  const needsAim = (!spell.target && spell.verbs.some((v) => v.noTarget === 'air')) || isAirTarget(spell);
  if (needsAim && !params.aimAt && !params.aimPoint) return `${isAirTarget(spell) ? 'The air' : 'Pushing the air'} needs somewhere to aim.`;
  if (!spell.target && spell.verbs.some((v) => v.noTarget === 'ward') && !params.wardType) return 'Choose a ward type.';
  if (params.aimAt) {
    if (params.aimAt === caster.id) return 'A caster cannot aim at themselves.';
    if (!findPosition(state, params.aimAt)) return `Unknown aim ${params.aimAt}.`;
    const who = state.casters.find((c) => c.id === params.aimAt);
    if (who && !canSee(state, caster, who)) return `You cannot see ${who.name}.`;
  }
  if (params.aimPoint && isOffTile(state.tile, params.aimPoint)) return 'That is off the tile.';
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
  const narrow = spell.modifiers.some((m) => m.effect === 'narrow');
  const wide = spell.modifiers.some((m) => m.effect === 'wide');
  const slowly = spell.modifiers.some((m) => m.effect === 'spread');
  for (const verb of spell.verbs) {
    if (spell.target && isAirTarget(spell)) {
      onAir(state, caster, verb, params, { wide, narrow, slowly });
      continue;
    }
    if (!spell.target) {
      if (verb.noTarget === 'ward' && params.wardType) {
        const pool = powerValue(verb, params.power);
        caster.wards.push({ id: newId(state, 'ward'), type: params.wardType, pool, source: { kind: 'caster' }, broken: false });
        log(state, caster.id, `${caster.name} raises ${article(params.wardType)} ${params.wardType} ward (${vael(pool)}).`);
      } else if (verb.noTarget === 'air') {
        gust(state, caster, verb, params, 1);
      }
      continue;
    }
    for (const target of targets) {
      if (target.kind === 'caster') onCaster(state, caster, verb, target.caster, params);
      else onObject(state, caster, verb, target, params, narrow);
    }
  }

  // Held spells: one sustained entry per spell, upkeep from the lines of the verbs that hold.
  const holdVerbs = spell.verbs.filter((v) => v.sustained).map((v) => v.id);
  const holdTotal = price.lines.filter((l) => holdVerbs.includes(l.verb)).reduce((s, l) => s + l.total, 0);
  const held = targets.filter((t) => t.kind === 'object' && t.object.heldBy === caster.id).map(boundId);
  if (holdTotal > 0 && held.length > 0) {
    caster.sustained.push({ id: newId(state, 'hold'), label, targetIds: held, upkeep: holdTotal * TUNING.spells.sustainUpkeepShare });
  }
}

function onObject(state: Encounter, caster: Caster, verb: VerbRune, target: Bound & { kind: 'object' }, params: CastParams, narrow = false): void {
  const o = target.object;
  const name = objectName(o);
  const value = powerValue(verb, params.power);
  switch (verb.costModel) {
    case 'lift': {
      o.height = value;
      o.heldBy = caster.id;
      const over = o.river ? null : aimPosition(state, params);
      if (over && params.aimAt !== o.id) {
        o.position = { ...over };
        const who = state.casters.find((c) => c.id === params.aimAt);
        const what = who ? who.name : params.aimAt ? `the ${objectName(state.objects.find((x) => x.id === params.aimAt)!)}` : 'the aim';
        log(state, caster.id, `The ${name} rises ${value.toFixed(1)} m and hangs over ${what}.`);
      } else if (o.kind === 'water' && o.temperature >= 0) {
        log(state, caster.id, `A wall of water rises ${value.toFixed(1)} m from the ${name}.`);
      } else log(state, caster.id, `The ${name} rises ${value.toFixed(1)} m.`);
      break;
    }
    case 'kinetic': {
      if (o.fallLength) {
        topple(state, caster, o, params);
        break;
      }
      if (o.burning && o.fixed) {
        steer(state, caster, o, params);
        break;
      }
      if (o.kind === 'water' && o.temperature >= 0) {
        throwWater(state, caster, o, value, params);
        break;
      }
      releaseHold(state, o.id);
      o.height = 0;
      o.heldBy = null;
      throwObject(state, caster, o, value, params);
      break;
    }
    case 'thermal': {
      const material = MATERIALS[o.material];
      const delta = (verb.heatSign ?? 1) * value;
      // Protection runes (the sword) take the heat first; their wearer's gem pays.
      const share = o.wards && o.wornBy && material ? runeShield(state, caster, o, material, delta) : 1;
      if (share <= 0) break;
      const t0 = o.temperature;
      const part = narrow && material ? heatedMass(target, true) : o.mass;
      if (narrow && part < o.mass) {
        // A small part of the target: its own temperature, its own fate (steam, a hot spot, a skin of ice).
        narrowHeat(state, caster, o, t0 + delta * share, part);
        break;
      }
      const before = material ? phaseAt(material, t0) : null;
      o.temperature = t0 + delta * share;
      const after = material ? phaseAt(material, o.temperature) : null;
      const change = before !== after && after
        ? o.kind === 'water' && after === 'solid' ? ' and freezes solid' : after === 'solid' ? ' and turns solid' : after === 'liquid' ? ' and melts' : ' and boils away'
        : '';
      log(state, caster.id, `The ${name} is now ${o.temperature.toFixed(0)} °C${change}.`);
      if (o.kind === 'water') waterPhase(state, caster, o, t0, before, after);
      if (material?.ignitionPoint !== undefined) {
        if (!o.burning && o.temperature >= material.ignitionPoint) {
          ignite(state, o, caster.id);
          log(state, caster.id, `The ${name} catches fire!`);
        } else if (o.burning && o.temperature < material.ignitionPoint) {
          extinguish(state, o);
          log(state, caster.id, `The fire on the ${name} goes out.`);
        }
      }
      updateHotPlate(state, o, t0);
      if (o.wornBy && material) wornHeat(state, caster, o, t0);
      break;
    }
    case 'stop':
      o.speed = 0;
      if (flowing(o)) {
        // Flowing water is held, not stopped: it drains every turn until released (spec 3.4).
        o.heldBy = caster.id;
        recordEvent(state, { type: 'hold', id: o.id });
        log(state, caster.id, `${caster.name} holds the ${name} still.`);
      } else {
        log(state, caster.id, `The ${name} stops.`);
      }
      break;
    case 'ward':
      break;
  }
}

/** A thrown thing flies at its aim. A wall of water in the way stops it; otherwise it lands, and hits whoever is there. */
function throwObject(state: Encounter, caster: Caster, o: WorldObject, speed: number, params: CastParams): void {
  const name = objectName(o);
  const aim = aimPosition(state, params);
  if (!aim) {
    o.speed = speed;
    log(state, caster.id, `The ${name} is flung at ${speed.toFixed(0)} m/s.`);
    return;
  }
  const wall = state.objects.find((w) => isWaterWall(w) && w.id !== o.id && distanceToSegment(w.position, o.position, aim) <= (w.radius ?? 0.5));
  if (wall) {
    o.position = { ...wall.position };
    log(state, caster.id, `The ${name} smacks into the wall of water and drops.`);
    return;
  }
  o.position = { ...aim };
  const victim = state.casters.find((c) => c.id === params.aimAt) ?? state.casters.find((c) => !c.knockedOut && distance(c.position, aim) <= TUNING.world.dropHitRadius);
  if (victim) hit(state, caster, victim, ['thrown', matterOf(o)], kineticCost(o.mass, speed), `The ${name}`);
  else log(state, caster.id, `The ${name} lands.`);
}

/** Water thrown at something: it douses a fire, drenches a mage, and lands as a puddle. River strips refill. */
function throwWater(state: Encounter, caster: Caster, o: WorldObject, speed: number, params: CastParams): void {
  const name = objectName(o);
  const aim = aimPosition(state, params);
  if (!aim) {
    log(state, caster.id, `The ${name} sloshes.`);
    return;
  }
  releaseHold(state, o.id);
  o.height = 0;
  o.heldBy = null;
  const fire = state.objects.find((f) => f.burning && !f.destroyed && (f.id === params.aimAt || distance(f.position, aim) <= (f.radius ?? 0.5) + TUNING.world.dropHitRadius));
  if (fire) {
    extinguish(state, fire);
    log(state, caster.id, `The ${name} douses the fire on the ${objectName(fire)}.`);
  }
  const victim = state.casters.find((c) => c.id === params.aimAt) ?? state.casters.find((c) => !c.knockedOut && distance(c.position, aim) <= TUNING.world.dropHitRadius);
  if (victim) {
    hit(state, caster, victim, ['thrown', 'liquid'], kineticCost(o.mass, speed), `The ${name}`, false);
    victim.soakedTurns = TUNING.world.soakedTurns;
    log(state, victim.id, `${victim.name} is drenched.`);
  }
  if (!fire && !victim) log(state, caster.id, `The ${name} splashes down.`);
  if (!o.river) o.position = { ...aim };
}

/** "push fire": the flames leap to the next thing that can burn in the aimed direction. */
function steer(state: Encounter, caster: Caster, o: WorldObject, params: CastParams): void {
  const aim = aimPosition(state, params) ?? { x: 2 * o.position.x - caster.position.x, y: 2 * o.position.y - caster.position.y };
  const to = steerFire(state, o, aim);
  if (to) log(state, caster.id, `The flames leap from the ${objectName(o)} to the ${objectName(to)}!`);
  else log(state, caster.id, `The flames on the ${objectName(o)} gutter and settle back.`);
}

/** A small part of a thing, heated or cooled on its own (narrow). */
function narrowHeat(state: Encounter, caster: Caster, o: WorldObject, t1: number, part: number): void {
  const name = objectName(o);
  const material = MATERIALS[o.material]!;
  if (o.kind === 'water' && o.temperature >= 0 && t1 >= material.boilPoint) {
    steamFrom(state, o.position, part);
    if (!o.river) o.mass = Math.max(0, o.mass - part);
    if (o.mass <= 0) o.destroyed = true;
    log(state, caster.id, `A kettle's worth of the ${name} boils off into a cloud of steam.`);
    return;
  }
  if (o.kind === 'water' && t1 < material.meltPoint) {
    o.temperature = t1; // a skin of ice is still ice to stand on
    log(state, caster.id, `A skin of ice forms on the ${name}.`);
    waterPhase(state, caster, o, 0, 'liquid', 'solid');
    return;
  }
  if (o.kind === 'stone' && t1 >= TUNING.world.hotPlateTemp) {
    const from = o.temperature;
    o.temperature = t1;
    log(state, caster.id, `A spot on the ${name} is now ${t1.toFixed(0)} °C.`);
    updateHotPlate(state, o, from);
    return;
  }
  if (material.ignitionPoint !== undefined && t1 >= material.ignitionPoint && !o.burning) {
    ignite(state, o, caster.id);
    log(state, caster.id, `The ${name} catches fire!`);
    return;
  }
  log(state, caster.id, `A part of the ${name} is now ${t1.toFixed(0)} °C.`);
}

/** Water that boils makes steam; a thawing strip drops whoever stood on it into the river. */
function waterPhase(state: Encounter, caster: Caster, o: WorldObject, t0: number, before: string | null, after: string | null): void {
  if (before === 'solid' && after !== 'solid' && o.river) {
    for (const c of standingOn(state, o)) {
      log(state, c.id, `The ice gives way under ${c.name}!`);
      const dir = unit(c.position.x - caster.position.x, c.position.y - caster.position.y);
      riverPlunge(state, c, dir, caster.side);
    }
  }
  if (before !== 'gas' && after === 'gas') {
    steamFrom(state, o.position, o.mass);
    if (!o.river) o.destroyed = true;
    else o.temperature = Math.max(t0, 0); // the river refills behind the steam
  }
}

/** A verb cast on the air at the aim: a gust, a fog bank, a warm draught. */
function onAir(state: Encounter, caster: Caster, verb: VerbRune, params: CastParams, mods: { wide: boolean; narrow: boolean; slowly: boolean }): void {
  const W = TUNING.world;
  const aim = aimPosition(state, params);
  if (!aim) return;
  const scale = mods.wide ? 1.6 : mods.narrow ? 0.6 : 1;
  switch (verb.costModel) {
    case 'kinetic':
      gust(state, caster, verb, params, airVolume(mods.wide, mods.narrow) / W.airVolume);
      break;
    case 'thermal': {
      const value = powerValue(verb, params.power);
      if ((verb.heatSign ?? 1) < 0) {
        if (value >= W.fogCoolDelta) {
          addCloud(state, 'fog', aim, W.fogRadius * scale, W.fogRounds + (mods.slowly ? W.fogSlowlyRounds : 0));
          log(state, caster.id, `A ${mods.slowly ? 'lingering ' : ''}bank of fog gathers.`);
        } else log(state, caster.id, 'The air chills, but no fog forms.');
      } else {
        const gone = warmClouds(state, aim, W.fogRadius * scale);
        log(state, caster.id, gone.length ? 'A warm draught thins the air.' : 'A warm draught stirs.');
      }
      break;
    }
    default:
      log(state, caster.id, 'The air does not answer.');
  }
}

/** A gust toward the aim: sets the wind, clears clouds there, and shoves a mage standing there. */
function gust(state: Encounter, caster: Caster, verb: VerbRune, params: CastParams, volumeShare: number): void {
  const aim = aimPosition(state, params);
  if (!aim) return;
  const dir = unit(aim.x - caster.position.x, aim.y - caster.position.y);
  setWind(state, dir);
  recordEvent(state, { type: 'gust', at: aim, dir });
  const moved = gustClouds(state, aim, dir);
  const speed = powerValue(verb, params.power);
  const victim = state.casters.find((c) => c.id === params.aimAt) ?? state.casters.find((c) => !c.knockedOut && c.id !== caster.id && distance(c.position, aim) <= TUNING.world.gustRadius);
  const fanned = state.objects.filter((o) => o.burning && !o.destroyed && distance(o.position, aim) <= TUNING.world.gustRadius + (o.radius ?? 0.5));
  log(state, caster.id, `A gust rushes ${victim ? `at ${victim.name}` : moved.length ? 'through the haze' : fanned.length ? 'into the flames' : 'across the ground'}: the wind now blows that way.`);
  if (!victim) return;
  const airEnergy = 0.5 * TUNING.physics.airDensity * TUNING.physics.airPushVolume * volumeShare * speed * speed;
  const delivered = airEnergy * TUNING.physics.airCoupling;
  const through = hit(state, caster, victim, 'air', delivered, 'a wall of air', false);
  shove(state, victim, caster.position, through, caster);
}

/**
 * A warded item's protection runes resist being heated or chilled. Returns the share
 * of the change that still gets through (0 when the runes hold).
 */
function runeShield(state: Encounter, caster: Caster, o: Encounter['objects'][number], material: NonNullable<(typeof MATERIALS)[string]>, delta: number): number {
  const wearer = state.casters.find((c) => c.id === o.wornBy);
  if (!wearer || !o.wards) return 1;
  const incoming = thermalCost(material, o.mass, o.temperature, o.temperature + delta) * TUNING.physics.heatScale * TUNING.hits.energyFactor;
  if (incoming <= 0) return 1;
  const out = resolveWards(o.wards, wearer, delta > 0 ? 'heat' : 'cold', incoming);
  const held = out.absorbedByPool + out.paidBySource;
  if (held > 0) {
    addHarm(state, caster.side, wearer, out.absorbedByPool + out.paidBySource);
    recordEvent(state, { type: 'hit', id: wearer.id, energy: 0, ward: held, broke: out.broken.length > 0 });
    const gem = wearer.gems.find((g) => o.wards!.some((w) => w.source.kind === 'gem' && w.source.gemId === g.id));
    log(state, caster.id, `The runes on the ${objectName(o)} take the heat${out.paidBySource > 0 ? ` (the pommel gem pays ${vael(out.paidBySource)}${gem ? `, ${vael(gem.energy)} left` : ''})` : ''}${out.broken.length ? ' and a rune breaks' : ''}.`);
  }
  return out.through / incoming;
}

/** A sword strike: physical, close range. A solid ward stops it; a thrown ward does not (a blade is not thrown). */
export function strike(state: Encounter, attacker: Caster, target: Caster): void {
  spend(attacker, TUNING.sword.cost);
  log(state, attacker.id, `${attacker.name} strikes ${target.name} with the sword.`);
  hit(state, attacker, target, ['strike', 'solid'], TUNING.sword.damage, 'The blade');
}

/** A heated or chilled worn item: one elemental hit on its wearer (spec 4.4). */
function wornHeat(state: Encounter, heater: Caster, o: Encounter['objects'][number], before: number): void {
  const wearer = state.casters.find((c) => c.id === o.wornBy);
  const material = MATERIALS[o.material];
  if (!wearer || !material) return;
  const body = TUNING.world.bodyTemperature;
  if (Math.abs(o.temperature - body) <= Math.abs(before - body)) return; // no worse than it was
  const energy = thermalCost(material, o.mass, body, o.temperature) * TUNING.world.wornHeatShare;
  hit(state, heater, wearer, o.temperature > body ? 'heat' : 'cold', energy, `The ${o.temperature > body ? 'searing' : 'freezing'} ${objectName(o)}`);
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
      hit(state, caster, c, ['falling', 'solid'], toppleCost(o.mass, length), `The falling ${objectName(o)}`);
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

/** Resolve a hit against wards; damage that gets through drains energy (unless it is only a shove). */
/**
 * Resolve a hit against wards. Damage (rocks, heat) is scaled to what the body would
 * suffer *before* the wards see it, so a ward wears down exactly as fast as its
 * wearer would. Shoves (body spells, air) stay in physical joules: they move, not hurt.
 */
function hit(state: Encounter, attacker: Caster | null, victim: Caster, tag: HitTag | readonly HitTag[], energy: number, what: string, drains = true): number {
  const tags: readonly HitTag[] = typeof tag === 'string' ? [tag] : tag;
  const harms = drains && !tags.includes('body') && !tags.includes('air');
  const incoming = harms ? energy * TUNING.hits.energyFactor : energy;
  const before = victim.energy;
  // Spoken with the victim's true name (spec 6.3), a spell cast at the body (air, body, heat or cold on the skin)
  // skips the wards entirely. Thrown, falling and dropped things, and the blade, are not spoken: wards answer them.
  const spoken = !!attacker && knowsName(state, attacker.id, victim.id) && tags.some((t) => NAMED_TAGS.includes(t));
  const named = spoken && victim.wards.some((w) => !w.broken && wardStops(w.type, tags));
  const out = named
    ? { incoming, absorbedByPool: 0, paidBySource: 0, through: incoming, broken: [], held: [], passed: [] }
    : resolveHit(victim, tags, incoming);
  if (named) recordEvent(state, { type: 'named', id: victim.id });
  const parts: string[] = [];
  // Name the rule that held, so the player learns the sentence they have to get around (spec 5).
  for (const t of out.held) recordEvent(state, { type: 'ward', id: victim.id, wardType: t, rule: wardRule(t), held: true });
  for (const t of out.passed) recordEvent(state, { type: 'ward', id: victim.id, wardType: t, rule: wardRule(t), held: false });
  if (attacker) noteRules(state, attacker.id, victim.id, [...out.held, ...out.passed]);
  const quote = (t: WardType) => `"${wardRule(t).replace(/\.$/, '')}"`;
  if (out.absorbedByPool + out.paidBySource > 0) parts.push(`${out.held.map(quote).join(' and ')} holds (${vael(out.absorbedByPool + out.paidBySource)})`);
  if (out.broken.length > 0) parts.push(`${out.broken.length > 1 ? 'the wards break' : 'the ward breaks'}`);
  if (out.held.length === 0 && out.passed.length > 0) parts.push(`past ${out.passed.map(quote).join(' and ')}`);
  if (named) parts.push(`spoken by name, the wards do not answer`);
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

/** The opposing mage holding a counter that this spell is aimed at (spec 8.2), if any. */
export function counterFor(state: Encounter, caster: Caster, targets: readonly Bound[], params: CastParams): Caster | null {
  for (const c of state.casters) {
    if (!c.counter || c.side === caster.side || c.knockedOut) continue;
    const aimed = params.aimAt === c.id || targets.some((t) => (t.kind === 'caster' ? t.caster.id === c.id : t.object.wornBy === c.id));
    if (aimed && canSee(state, c, caster)) return c;
  }
  return null;
}

/**
 * Counter casters (spec 8.2): a held counter meets the first spell aimed at its holder. If its pool
 * covers the spell's physics, the holder pays that and the spell unravels mid-flight (the caster has
 * already paid); if not, the counter breaks for its whole pool and the spell goes on. Returns true
 * when the spell unravelled.
 */
function counterSpell(state: Encounter, caster: Caster, targets: readonly Bound[], params: CastParams, price: SpellPrice, label: string): boolean {
  const holder = counterFor(state, caster, targets, params);
  if (!holder?.counter) return false;
  const physics = price.lines.reduce((sum, l) => sum + l.physics * l.distanceMult, 0);
  const pool = holder.counter.pool;
  delete holder.counter;
  const cancelled = pool >= physics;
  const paid = spend(holder, cancelled ? physics : pool);
  recordEvent(state, { type: 'counter', by: holder.id, caster: caster.id, cancelled, spent: paid });
  if (cancelled) log(state, holder.id, `${holder.name} counters "${label}": it unravels mid-flight (${vael(paid)}).`);
  else log(state, holder.id, `${holder.name} tries to counter "${label}", but it is too strong: the counter breaks (${vael(paid)}).`);
  return cancelled;
}

/**
 * Ward specialists (spec 8.2): a rule with reach guards the things near its caster. Each guarded
 * object's share of the spell (its physics, carried over the distance) meets the ward as a `near`
 * hit; if the ward holds, the spell does not take hold of that object. The caster has paid anyway.
 */
function guardNear(state: Encounter, caster: Caster, targets: readonly Bound[], price: SpellPrice): Bound[] {
  const out: Bound[] = [];
  for (const t of targets) {
    if (t.kind !== 'object' || t.object.wornBy) {
      out.push(t);
      continue;
    }
    const o = t.object;
    const share = price.lines.filter((l) => l.targetId === o.id).reduce((sum, l) => sum + l.physics * l.distanceMult, 0);
    let kept = false;
    for (const owner of state.casters) {
      if (owner.side === caster.side || owner.knockedOut) continue;
      const wards = owner.wards.filter((w) => {
        const reach = WARDS[w.type].reach;
        return !w.broken && reach !== undefined && distance(owner.position, o.position) <= reach + (o.radius ?? 0);
      });
      if (wards.length === 0) continue;
      const res = resolveWards(wards, owner, 'near', share);
      for (const type of res.held) recordEvent(state, { type: 'ward', id: owner.id, wardType: type, rule: wardRule(type), held: true });
      addHarm(state, caster.side, owner, res.absorbedByPool + res.paidBySource);
      if (res.through <= 0) {
        kept = true;
        recordEvent(state, { type: 'kept', id: o.id, by: owner.id });
        log(state, owner.id, `"${wardRule(res.held[0]!).replace(/\.$/, '')}" holds (${vael(res.absorbedByPool + res.paidBySource)}): the ${objectName(o)} does not answer.`);
        break;
      }
      log(state, owner.id, `${owner.name}'s keeping ward breaks: the ${objectName(o)} answers.`);
    }
    if (!kept) out.push(t);
  }
  return out;
}

/** Hit tags a true name speaks past: spells cast at the body itself. */
const NAMED_TAGS: readonly HitTag[] = ['air', 'body', 'heat', 'cold'];

/** Slide a caster directly away from `from` using `energy` joules. Ice slides farther; the river may take them. */
export function shove(state: Encounter, victim: Caster, from: Vec2, energy: number, by: Caster | null = null): void {
  const icy = standingOnIce(state, victim.position);
  // A mage on firm ground braces (gameplay pass): the first `footing` joules only rock them. Ice gives no footing.
  const braced = icy ? 0 : TUNING.physics.footing;
  const slide = slideDistance(energy - braced, TUNING.physics.casterMass, icy ? TUNING.world.iceFriction : TUNING.physics.groundFriction);
  const d = icy ? slide : Math.min(slide, TUNING.physics.maxSlide);
  if (d <= 0) {
    log(state, victim.id, `${victim.name} braces and keeps their footing.`);
    return;
  }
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

/** Everything a caster held among `ids` is let go: lifted loads drop, held river strips surge. */
export function letGo(state: Encounter, caster: Caster, ids: readonly string[]): void {
  const river: WorldObject[] = [];
  for (const id of ids) {
    const o = state.objects.find((x) => x.id === id);
    if (!o || o.heldBy !== caster.id) continue;
    if (flowing(o)) river.push(o);
    else dropObject(state, o, caster);
  }
  if (river.length > 0) surge(state, caster, river);
}

/** Let go of a held spell: objects drop (on whoever stands beneath), upkeep stops. */
export function releaseSustained(state: Encounter, caster: Caster, sustainedId: string): boolean {
  const s = caster.sustained.find((x) => x.id === sustainedId);
  if (!s) return false;
  caster.sustained = caster.sustained.filter((x) => x.id !== sustainedId);
  log(state, caster.id, `${caster.name} releases "${s.label}".`);
  letGo(state, caster, s.targetIds);
  return true;
}

/** Solid or liquid, for the tags a hit carries. */
function matterOf(o: WorldObject): HitTag {
  return o.kind === 'water' && o.temperature >= 0 ? 'liquid' : 'solid';
}

/**
 * A held object falls. Whoever stands beneath takes it as a `dropped` hit: a solid lands
 * like a rock, water soaks them (and is not solid, so a thrown or solid ward lets it through).
 */
export function dropObject(state: Encounter, o: WorldObject, by: Caster | null): void {
  const height = o.height;
  o.height = 0;
  o.heldBy = null;
  if (height <= 0) return;
  const matter = matterOf(o);
  const beneath = state.casters.filter((c) => !c.knockedOut && distance(c.position, o.position) <= TUNING.world.dropHitRadius);
  recordEvent(state, { type: 'drop', id: o.id, onto: beneath[0]?.id ?? null });
  if (beneath.length === 0) {
    log(state, by?.id ?? null, `The ${objectName(o)} drops to the ground.`);
    return;
  }
  for (const c of beneath) {
    if (matter === 'liquid') {
      hit(state, by, c, ['dropped', 'liquid'], liftCost(o.mass, height), `The falling ${objectName(o)}`, false);
      c.soakedTurns = TUNING.world.soakedTurns;
      log(state, c.id, `${c.name} is drenched.`);
    } else {
      hit(state, by, c, ['dropped', 'solid'], liftCost(o.mass, height), `The falling ${objectName(o)}`);
    }
  }
  if (matter === 'liquid') douseAround(state, o.position);
}

/** Water landing on a fire puts it out. */
function douseAround(state: Encounter, p: Vec2): void {
  for (const f of state.objects) {
    if (!f.burning || f.destroyed) continue;
    if (distance(f.position, p) <= (f.radius ?? 0.5) + TUNING.world.dropHitRadius) {
      f.burning = 0;
      log(state, null, `The water puts out the fire on the ${objectName(f)}.`);
    }
  }
}
