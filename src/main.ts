import { LOOK } from './data/look';
import { TUNING } from './data/tuning';
import { abel, shareOfBody, strengthShare } from './engine/body';
import { act, canAct, canRelease, createMission, isOver, opening as openingOf, walkLeft, walkTarget } from './engine/fight';
import { coverAt } from './engine/night';
import { previewAction } from './engine/preview';
import { knockoutForce } from './engine/shove';
import { deepSleepForce } from './engine/spells';
import type { Action, FightState, MissionId } from './engine/types';
import { NIGHT_LANTERN } from './data/night';
import { GameView } from './render/view';
import { startViewer } from './render/viewer';
import { DEFAULT_FORCE, menuFor, pulseTargets, SPELL_VERB, theirTurnText, tipFor, turnLabel, turnText, walkCover, type SliderSpell } from './ui/actions';
import { reasonOf, showFault } from './ui/fault';
import { Hud, pct } from './ui/hud';

const params = new URLSearchParams(location.search);
const view = params.get('view');
const stage = document.getElementById('stage')!;
const hudRoot = document.getElementById('hud')!;

if (view === 'models' || view === 'abel') startViewer(stage, view === 'abel');
else void startGame();

/** Start a mission afresh, keeping the page's other settings (such as ?fast). */
function goTo(mission: MissionId): void {
  const url = new URL(location.href);
  if (mission === 'night') url.searchParams.set('mission', 'night');
  else url.searchParams.delete('mission');
  location.assign(url.toString());
}

async function startGame(): Promise<void> {
  const fast = params.has('fast');
  const mission: MissionId = params.get('mission') === 'night' ? 'night' : 'riverbank';
  document.body.classList.toggle('night', mission === 'night');
  if (mission === 'night') document.title = 'Earthseed: The Night Camp';
  let state: FightState = createMission(mission);
  /** Where a retry starts: the first turn after the first blow, or the first turn of the gem's hold. */
  let checkpoint: FightState | null = null;
  const gv = openView(state);
  if (!gv) return;
  watchContext(gv.renderer.domElement);
  const hud = new Hud(hudRoot);
  if (fast) {
    gv.speed = 4;
    hud.autoLineScale = 0.25;
  }
  let busy = true;
  let casting: { spell: SliderSpell; target: string; force: number } | null = null;
  /** The action playing now ends Abel's turn, so the soldiers move next. */
  let ending = false;

  gv.onSay = (line) => hud.say(line);
  gv.onDrain = (amount, reason) => {
    hud.floatDrain(amount / TUNING.body.abelMax, reason);
  };
  gv.onBeat = () => {};
  // Once the soldiers have moved, whatever the gem says next is said on Abel's turn.
  gv.onTurn = (turn, fight, hold) => {
    ending = false;
    hud.setTurn(fight ? turnLabel(turn, mission, hold) : null);
  };

  const refresh = () => {
    hud.setStrength(strengthShare(state), 0);
    hud.setShell(state.shellOn, canRelease(state) && !busy);
    const theirMove = busy && ending && !isOver(state);
    hud.setTurn(theirMove ? theirTurnText(state) : busy && isOver(state) ? null : turnText(state), theirMove && (state.beat === 'fight' || state.beat === 'hiding'));
    hud.setEndTurn(!busy && !isOver(state));
    gv.setPulses(state, busy ? [] : pulseTargets(state));
    gv.showWalkRange(busy || isOver(state) ? null : abel(state).pos, walkLeft(state));
  };

  const run = async (a: Action) => {
    if (busy || !canAct(state, a)) return;
    hud.closeMenu();
    hud.closeCast();
    casting = null;
    hud.showTip(0, 0, null);
    busy = true;
    ending = a.kind === 'strike' || a.kind === 'push' || a.kind === 'wait';
    refresh();
    const r = act(state, a);
    const before = state;
    hud.setStrength(strengthShare(before), 0);
    // Show strength falling as drains play.
    let shown = strengthShare(before);
    const drain = gv.onDrain;
    gv.onDrain = (amount, reason) => {
      shown -= shareOfBody(before, amount);
      hud.setStrength(shown, 0);
      drain(amount, reason);
    };
    await gv.play(r.events, r.state);
    gv.onDrain = drain;
    state = r.state;
    if (!checkpoint && (state.beat === 'fight' || state.beat === 'holding')) checkpoint = state;
    busy = false;
    hud.clearVoice();
    refresh();
    if (state.beat === 'won') await won();
    else if (state.beat === 'lost') await lost();
    else if (state.beat === 'caught' || state.beat === 'slept' || state.beat === 'broke') await nightEnd();
  };

  const won = async () => {
    busy = true;
    refresh();
    const fallen = state.actors.filter((a) => a.kind === 'soldier');
    const swept = fallen.filter((a) => a.state === 'swept').length;
    const choice = await hud.showCard({
      title: 'Together again',
      sub: 'The Riverbank',
      body: [
        'Mother holds you too tightly. Father looks at the branch, then at the gem, and says nothing.',
        'Somewhere in the trees the young soldier is still running, and he saw everything. The town is eight kilometres east. Reach it before he brings the others.',
      ],
      stats: [
        ['strength left', pct(strengthShare(state))],
        ['turns', String(state.turn - 1)],
        ['taken by the river', String(swept)],
      ],
      button: 'Go on',
      alt: 'Play again',
    });
    if (choice === 'main') goTo('night');
    else location.reload();
  };

  /**
   * Where the night stops for now: seen by the lantern, the gem's hold run out, or the young soldier
   * asleep. The fight with the mage comes next and is not built yet.
   */
  const nightEnd = async () => {
    busy = true;
    refresh();
    const soldier = state.actors.find((a) => a.id === NIGHT_LANTERN)!;
    const card =
      state.beat === 'caught'
        ? {
            title: 'Seen',
            body: [
              'The lantern swings onto you. The young soldier shouts, and the mage turns toward you, unhurried.',
              'This is where the fight will start; it is not built yet. For now, try again, and keep a trunk between you and the lantern.',
            ],
          }
        : state.beat === 'broke'
          ? {
              title: 'He breaks free',
              body: [
                'The gem’s grip tears loose. The mage shakes his head clear and looks straight at your tree.',
                'This is where the fight will start, with the young soldier still awake; it is not built yet. Try again: put him to sleep before the hold runs out, or lend the gem strength.',
              ],
            }
          : {
              title: soldier.wakeIn === undefined ? 'Asleep till morning' : 'Dozing',
              body: [
                soldier.wakeIn === undefined
                  ? 'The young soldier sleeps by the fire, his lantern on the ground beside him. The mage stands rigid in the gem’s grip.'
                  : `The young soldier dozes by the fire. He will wake in ${soldier.wakeIn} turn${soldier.wakeIn === 1 ? '' : 's'}, or at a shout.`,
                'To be continued: next, you go after the mage while the gem still holds him.',
              ],
            };
    const choice = await hud.showCard({
      ...card,
      sub: 'The Night Camp',
      stats: [
        ['strength left', pct(strengthShare(state))],
        ['turns', String(state.turn)],
        ...(state.beat === 'slept' ? [['turns of hold left', String(state.hold)] as [string, string]] : []),
      ],
      button: 'Play the night again',
      alt: 'The riverbank',
    });
    goTo(choice === 'main' ? 'night' : 'riverbank');
  };

  const lost = async () => {
    busy = true;
    refresh();
    const choice = await hud.showCard({
      title: 'You fall',
      sub: mission === 'night' ? 'The Night Camp' : 'The Riverbank',
      body: [
        'Your strength runs out and the world goes grey.',
        mission === 'night'
          ? 'The spell and the strength you lend the gem draw on the same body. Spend it where it matters.'
          : 'Every spell, every blow and the ward on the branch draw on the same body. Spend it where it matters.',
      ],
      button: 'Try again',
      alt: 'Start over',
    });
    state = choice === 'main' && checkpoint ? checkpoint : createMission(mission);
    if (choice === 'alt') checkpoint = null;
    gv.sync(state);
    busy = false;
    refresh();
    if (state.beat === 'intro' || state.beat === 'asleep') await opening();
  };

  // ---------- pointer ----------

  let hoverThing: string | null = null;
  const canvas = gv.renderer.domElement;

  const previewFor = (a: Action) => {
    const p = previewAction(state, a);
    hud.setStrength(strengthShare(state), p.ok ? p.share : 0);
    const me = abel(state).pos;
    gv.showGhost({
      ...(p.walkTo ? { walkFrom: me, walkTo: p.walkTo } : {}),
      ...(p.shove ? { shove: p.shove } : {}),
    });
    return p;
  };

  canvas.addEventListener('pointermove', (e) => {
    if (busy || hud.casting) return;
    const hit = gv.pick(e.clientX, e.clientY);
    const thing = hit?.thing ?? null;
    if (thing !== hoverThing) {
      hoverThing = thing;
      gv.setHover(state, thing);
    }
    if (hud.menuOpen) return;
    if (!hit) {
      hud.showTip(0, 0, null);
      gv.clearGhost();
      return;
    }
    if (thing === 'ground') {
      const to = walkTarget(state, hit.ground);
      const me = abel(state).pos;
      if (walkLeft(state) > 0.05 && Math.hypot(to.x - me.x, to.y - me.y) > 0.05) {
        const cover = walkCover(state, to);
        gv.showGhost({ walkFrom: me, walkTo: to, bad: cover?.bad, warn: cover?.warn });
        const walk = `Walk ${Math.hypot(to.x - me.x, to.y - me.y).toFixed(1)} m`;
        hud.showTip(e.clientX, e.clientY, cover ? `${walk} · ${cover.tip}` : walk);
      } else {
        gv.clearGhost();
        hud.showTip(e.clientX, e.clientY, walkLeft(state) <= 0.05 ? 'No more walking this turn' : null);
      }
      return;
    }
    gv.clearGhost();
    hud.showTip(e.clientX, e.clientY, tipFor(state, thing!));
  });

  // Right-click backs out of a menu or the force slider.
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    hud.closeMenu();
    if (casting) cancelCast();
    gv.clearGhost();
  });

  canvas.addEventListener('click', (e) => {
    if (busy || e.button !== 0) return;
    if (hud.casting) return;
    if (hud.menuOpen) {
      hud.closeMenu();
      gv.clearGhost();
      hud.setStrength(strengthShare(state), 0);
      return;
    }
    const hit = gv.pick(e.clientX, e.clientY);
    if (!hit) return;
    if (hit.thing === 'ground') {
      const to = walkTarget(state, hit.ground);
      void run({ kind: 'walk', to });
      return;
    }
    const menu = menuFor(state, hit.thing);
    if (!menu) return;
    hud.showTip(0, 0, null);
    const at = gv.screenOf(state, hit.thing);
    hud.openMenu(
      at.x,
      at.y - 10,
      menu.title,
      menu.items,
      (id) => {
        const item = menu.items.find((i) => i.id === id)!;
        if (item.action.kind === 'castSetup') openCast(item.action.spell, item.action.target);
        else void run(item.action);
      },
      (id) => {
        const item = id ? menu.items.find((i) => i.id === id) : null;
        if (!item) {
          gv.clearGhost();
          hud.setStrength(strengthShare(state), 0);
          return;
        }
        const a: Action = item.action.kind === 'castSetup' ? { kind: item.action.spell, target: item.action.target, force: DEFAULT_FORCE } : item.action;
        previewFor(a);
      },
    );
  });

  // ---------- the strength slider ----------

  const castAction = (c: { spell: SliderSpell; target: string; force: number }): Action => ({ kind: c.spell, target: c.target, force: c.force });
  const updateCast = () => {
    if (!casting) return;
    const p = previewFor(castAction(casting));
    hud.updateCast(p.line, p.share, p.ok);
    // The target, the path and the landing spot must stay in sight while the slider is open.
    const points = [gv.screenOf(state, casting.target)];
    if (p.shove) {
      const { from, to } = p.shove;
      for (const u of [0.5, 1]) points.push(gv.screenOfGround(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u));
    }
    hud.avoidWithCast(points);
  };
  const openCast = (spell: SliderSpell, target: string) => {
    hud.closeMenu();
    casting = { spell, target, force: DEFAULT_FORCE };
    const name = state.actors.find((a) => a.id === target)!.name;
    hud.openCast(
      `${SPELL_VERB[spell]}, at ${name}`,
      DEFAULT_FORCE,
      (f) => {
        if (casting) casting.force = f;
        updateCast();
      },
      () => casting && void run(castAction(casting)),
      cancelCast,
      spell === 'push' ? { at: knockoutForce(), label: 'knocks out' } : { at: deepSleepForce(), label: 'till morning' },
      spell === 'push' ? ['gentle', 'hard'] : ['doze', 'deep'],
    );
    updateCast();
  };
  const cancelCast = () => {
    casting = null;
    hud.closeCast();
    gv.clearGhost();
    hud.setStrength(strengthShare(state), 0);
  };

  hud.onRelease = () => void run({ kind: 'release' });
  hud.onEndTurn = () => void run({ kind: 'wait' });

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hud.closeMenu();
      if (casting) cancelCast();
    }
    if (e.key === ' ' && casting) {
      e.preventDefault();
      void run(castAction(casting));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      hud.advanceLine();
    }
    if (e.key === 'q' || e.key === 'Q') gv.rig.rotate(-1);
    if (e.key === 'e' || e.key === 'E') gv.rig.rotate(1);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const step = LOOK.camera.zoomStep;
    gv.rig.zoomBy(e.deltaY < 0 ? step : 1 / step);
  }, { passive: false });

  // Read-only hook for browser checks: where things are on screen. It cannot change the game.
  (window as unknown as Record<string, unknown>).__game = {
    beat: () => state.beat,
    turn: () => state.turn,
    busy: () => busy,
    strength: () => strengthShare(state),
    zoom: () => gv.rig.zoom,
    screenOf: (thing: string) => gv.screenOf(state, thing),
    groundAt: (x: number, y: number) => gv.screenOfGround(x, y),
    thingAt: (x: number, y: number) => gv.pick(x, y)?.thing ?? null,
    actor: (id: string) => {
      const a = state.actors.find((x) => x.id === id)!;
      return { x: a.pos.x, y: a.pos.y, state: a.state, wakeIn: a.wakeIn ?? null };
    },
    intents: () => state.intents,
    mission: () => state.mission,
    stop: () => state.stop,
    hold: () => state.hold,
    cover: (x: number, y: number) => coverAt(state, { x, y }).kind,
    /** Frames drawn since the view (re)started. */
    frames: () => gv.renderer.info.render.frame,
  };

  // ---------- opening ----------

  /** The riverbank's opening lines, or the gem waking Abel at night. */
  const opening = async () => {
    busy = true;
    refresh();
    const r = openingOf(state);
    await gv.play(r.events, r.state);
    state = r.state;
    hud.clearVoice();
    busy = false;
    refresh();
  };

  refresh();
  await hud.showCard(
    mission === 'night'
      ? {
          title: 'The Night Camp',
          sub: 'Earthseed · chapter two',
          body: [
            'East of the river, in a hollow among old oaks, your family sleeps by a banked fire.',
            'The young soldier got away. Whatever he went back for, it is coming through the trees.',
          ],
          button: 'Begin',
        }
      : {
          title: 'The Riverbank',
          sub: 'Earthseed · chapter one',
          body: [
            'War came to the farms by the old forest. You ran for the trees; your family ran for the river.',
            'You are Abel. You are eighteen, half-elf, and the gem on your chest has been warm all day.',
          ],
          button: 'Begin',
        },
  );
  await opening();
}

/** The 3D view, or null after a card that says why it could not start: never a blank page. */
function openView(state: FightState): GameView | null {
  try {
    return new GameView(stage, state);
  } catch (err) {
    console.error(err);
    stage.replaceChildren();
    showFault(hudRoot, {
      title: 'The view could not start',
      body: [
        'Your browser would not open 3D graphics (WebGL) for this page.',
        'Close other tabs that use 3D, check that hardware acceleration is on, then try again.',
      ],
      why: reasonOf(err),
      button: 'Try again',
    });
    return null;
  }
}

/**
 * If the browser takes the 3D view away (to save memory, or after a graphics fault), say so once it
 * has been gone a moment, and offer a reload. The card goes away by itself if the view comes back.
 */
function watchContext(canvas: HTMLCanvasElement): void {
  let timer = 0;
  let card: HTMLElement | null = null;
  canvas.addEventListener('webglcontextlost', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      card ??= showFault(hudRoot, {
        title: 'The view stopped',
        body: ['Your browser paused the 3D graphics. It may come back by itself; if not, reload to start the scene again.'],
        button: 'Reload',
      });
    }, LOOK.render.lostGraceSeconds * 1000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(timer);
    card?.remove();
    card = null;
  });
}
