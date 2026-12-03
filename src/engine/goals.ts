/**
 * Goals and villagers (spec 8.1): every encounter is a situation with a goal, and
 * damage is never the score. Villagers walk toward safety at the end of each round
 * when the way is clear; the goal panel reads `goalStatus`.
 */
import { TUNING } from '../data/tuning';
import type { Caster, Encounter, Vec2, Villager } from './types';
import { distance } from './physics';
import { bridgeIntact, inRiver, isFrozen, objectName, onBridge } from './hazards';
import { clearLine, isHotPlate } from './world';
import { sideOfPolyline } from './geometry';
import { log } from './log';

const V = TUNING.villagers;

export interface GoalStatus {
  text: string;
  /** Progress toward the goal, in whole units (villagers safe, enemies fled). */
  progress: number;
  total: number;
  met: boolean;
  failed: boolean;
  /** One short line for the goal panel. */
  detail: string;
}

/** Where the goal stands right now. */
export function goalStatus(state: Encounter): GoalStatus | null {
  const g = state.goal;
  if (!g) return null;
  switch (g.kind) {
    case 'villagersCross': {
      const safe = state.villagers.filter((v) => v.state === 'safe').length;
      const hurt = state.villagers.filter((v) => v.state === 'hurt').length;
      const canStillMake = state.villagers.length - hurt;
      return {
        text: g.text,
        progress: safe,
        total: g.count,
        met: safe >= g.count,
        failed: canStillMake < g.count,
        detail: hurt > 0 ? `${safe} of ${g.count} safe · ${hurt} hurt` : `${safe} of ${g.count} safe`,
      };
    }
    case 'flee': {
      const c = state.casters.find((x) => x.id === g.casterId);
      const gone = c?.knockedOut === 'fled';
      return { text: g.text, progress: gone ? 1 : 0, total: 1, met: gone, failed: c?.knockedOut === 'collapse' || c?.knockedOut === 'offTile', detail: gone ? `${c?.name} has fled` : `${c?.name ?? g.casterId} still stands` };
    }
    case 'draw': {
      const n = state.drawnFrom.length;
      return { text: g.text, progress: Math.min(n, g.count), total: g.count, met: n >= g.count, failed: false, detail: n === 0 ? 'nothing drawn yet' : `${Math.min(n, g.count)} of ${g.count} drawn` };
    }
    case 'knockout': {
      const foes = state.casters.filter((c) => c.side === 'enemy');
      const down = foes.filter((c) => c.knockedOut).length;
      return { text: g.text, progress: down, total: foes.length, met: down === foes.length, failed: false, detail: `${down} of ${foes.length} down` };
    }
  }
}

/** Which bank of the river a point is on (0 without a river). */
export function bankOf(state: Encounter, p: Vec2): -1 | 0 | 1 {
  return state.river ? sideOfPolyline(p, state.river.points) : 0;
}

/** The way across for this villager: over the bridge, or over a frozen strip, or none. */
export function villagerRoute(state: Encounter, v: Villager, safe: Vec2): Vec2[] | null {
  const r = state.river;
  if (!r) return [safe];
  const b = r.bridge;
  const bridge = b ? state.objects.find((o) => o.id === b.id) : null;
  const bridgeOk = !!b && bridgeIntact(state) && !!bridge && !bridge.burning;
  if (b && bridgeOk) {
    // The bridge runs along x: the near end is on the villager's bank, the far end on the safe bank.
    const toSafe = Math.sign(safe.x - b.center.x) || -1;
    const near = { x: b.center.x - toSafe * (b.halfLength + 0.5), y: b.center.y };
    const far = { x: b.center.x + toSafe * (b.halfLength + 0.5), y: b.center.y };
    if (onBridge(state, v.position)) return [far, safe];
    if (bankOf(state, v.position) === bankOf(state, safe)) return [safe];
    return [near, far, safe];
  }
  if (bankOf(state, v.position) === bankOf(state, safe) && !onBridge(state, v.position)) return [safe];
  const strips = state.objects.filter((o) => o.river && isFrozen(o) && o.height === 0 && !o.destroyed);
  if (strips.length === 0) return null;
  const strip = strips.sort((a, c) => distance(a.position, v.position) - distance(c.position, v.position))[0]!;
  return [strip.position, safe];
}

/** An enemy mage close enough (and able to see) to stop villagers at `p`. */
function frightener(state: Encounter, p: Vec2): Caster | null {
  return state.casters.find((c) => c.side === 'enemy' && !c.knockedOut && distance(c.position, p) <= V.fear && clearLine(state, c.position, p)) ?? null;
}

/** Why villagers will not step onto `p` (null if they will). */
export function villagerBlockedAt(state: Encounter, p: Vec2): string | null {
  if (inRiver(state, p)) return 'the river';
  for (const o of state.objects) {
    if (o.destroyed) continue;
    const reach = (o.radius ?? 0.5) + V.fireFear;
    if (o.burning && distance(o.position, p) <= reach) return `the fire on the ${objectName(o)}`;
    if (isHotPlate(o) && distance(o.position, p) <= (o.radius ?? 0.3) + 0.3) return `the hot ${objectName(o)}`;
  }
  const foe = frightener(state, p);
  return foe ? foe.name : null;
}

/**
 * End of round: villagers caught on a burning bridge are hurt; the rest walk along
 * their way as far as it is clear, and become safe when they arrive.
 */
export function stepVillagers(state: Encounter): void {
  const g = state.goal;
  if (!g || g.kind !== 'villagersCross' || state.villagers.length === 0) return;
  const b = state.river?.bridge;
  const bridge = b ? state.objects.find((o) => o.id === b.id) : null;
  let moved = 0;
  let blocked: string | null = null;
  for (const v of state.villagers) {
    if (v.state === 'safe' || v.state === 'hurt') continue;
    if (bridge && bridge.burning && onBridge(state, v.position)) {
      v.state = 'hurt';
      log(state, null, `${v.name} is caught on the burning bridge!`);
      continue;
    }
    const route = villagerRoute(state, v, g.safe);
    if (!route) {
      blocked ??= 'no way across';
      continue;
    }
    const foe = frightener(state, v.position);
    if (foe) {
      blocked ??= foe.name;
      continue;
    }
    let budget = V.speed;
    let at = { ...v.position };
    let stopped: string | null = null;
    for (const wp of route) {
      while (budget > 1e-6 && distance(at, wp) > 1e-6 && !stopped) {
        const d = distance(at, wp);
        const stepLen = Math.min(V.sampleStep, d, budget);
        const next = { x: at.x + ((wp.x - at.x) / d) * stepLen, y: at.y + ((wp.y - at.y) / d) * stepLen };
        const why = villagerBlockedAt(state, next);
        if (why) {
          stopped = why;
          break;
        }
        at = next;
        budget -= stepLen;
      }
      if (stopped || budget <= 1e-6) break;
    }
    if (at.x !== v.position.x || at.y !== v.position.y) {
      v.position = at;
      v.state = 'crossing';
      moved += 1;
    } else if (stopped) blocked ??= stopped;
    if (distance(at, g.safe) <= V.arrive) {
      v.state = 'safe';
      log(state, null, `${v.name} reaches safety.`);
    }
  }
  if (moved > 0) log(state, null, moved === 1 ? 'A villager hurries on.' : `${moved} villagers hurry on.`);
  else if (blocked) log(state, null, `The villagers cower: ${blocked === 'no way across' ? 'there is no way across' : `${blocked} is in the way`}.`);
}

/** Result from the goal alone: met, or failed, or failed by the clock. */
export function goalResult(state: Encounter, roundOver: boolean): Encounter['result'] {
  const g = goalStatus(state);
  if (!g) return null;
  if (g.met) return { winner: 'player', reason: 'goal' };
  if (g.failed) return { winner: 'enemy', reason: 'goalFailed' };
  if (roundOver && state.round >= state.roundLimit) return { winner: 'enemy', reason: 'goalFailed' };
  return null;
}
