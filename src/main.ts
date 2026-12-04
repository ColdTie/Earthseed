import { LOOK } from './data/look';
import { TUNING } from './data/tuning';
import { abel, shareOfBody, strengthShare } from './engine/body';
import { act, canAct, canRelease, createFight, isOver, OPENING_LINES, walkLeft, walkTarget } from './engine/fight';
import { previewAction } from './engine/preview';
import { knockoutForce } from './engine/shove';
import type { Action, FightState } from './engine/types';
import { GameView } from './render/view';
import { startViewer } from './render/viewer';
import { DEFAULT_FORCE, menuFor, pulseTargets, tipFor, turnLabel, turnText } from './ui/actions';
import { reasonOf, showFault } from './ui/fault';
import { Hud, pct } from './ui/hud';

const params = new URLSearchParams(location.search);
const view = params.get('view');
const stage = document.getElementById('stage')!;
const hudRoot = document.getElementById('hud')!;

if (view === 'models' || view === 'abel') startViewer(stage, view === 'abel');
else void startGame();

async function startGame(): Promise<void> {
  const fast = params.has('fast');
  let state: FightState = createFight();
  /** Where a retry starts: the first turn after the first blow. */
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
  let casting: { target: string; force: number } | null = null;
  /** The action playing now ends Abel's turn, so the soldiers move next. */
  let ending = false;

  gv.onSay = (line) => hud.say(line);
  gv.onDrain = (amount, reason) => {
    hud.floatDrain(amount / TUNING.body.abelMax, reason);
  };
  gv.onBeat = () => {};
  // Once the soldiers have moved, whatever the gem says next is said on Abel's turn.
  gv.onTurn = (turn, fight) => {
    ending = false;
    hud.setTurn(fight ? turnLabel(turn) : null);
  };

  const refresh = () => {
    hud.setStrength(strengthShare(state), 0);
    hud.setShell(state.shellOn, canRelease(state) && !busy);
    const theirMove = busy && ending && !isOver(state);
    hud.setTurn(theirMove ? 'They move…' : busy && isOver(state) ? null : turnText(state), theirMove && state.beat === 'fight');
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
    if (!checkpoint && state.beat === 'fight') checkpoint = state;
    busy = false;
    hud.clearVoice();
    refresh();
    if (state.beat === 'won') await won();
    else if (state.beat === 'lost') await lost();
  };

  const won = async () => {
    busy = true;
    refresh();
    const fallen = state.actors.filter((a) => a.kind === 'soldier');
    const swept = fallen.filter((a) => a.state === 'swept').length;
    await hud.showCard({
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
      button: 'Play again',
    });
    location.reload();
  };

  const lost = async () => {
    busy = true;
    refresh();
    const choice = await hud.showCard({
      title: 'You fall',
      sub: 'The Riverbank',
      body: [
        'Your strength runs out and the world goes grey.',
        'Every spell, every blow and the ward on the branch draw on the same body. Spend it where it matters.',
      ],
      button: 'Try again',
      alt: 'Start over',
    });
    state = choice === 'main' && checkpoint ? checkpoint : createFight();
    if (choice === 'alt') checkpoint = null;
    gv.sync(state);
    busy = false;
    refresh();
    if (state.beat === 'intro') await opening();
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
        gv.showGhost({ walkFrom: me, walkTo: to });
        hud.showTip(e.clientX, e.clientY, `Walk ${Math.hypot(to.x - me.x, to.y - me.y).toFixed(1)} m`);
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
        if (item.action.kind === 'pushSetup') openCast(item.action.target);
        else void run(item.action);
      },
      (id) => {
        const item = id ? menu.items.find((i) => i.id === id) : null;
        if (!item) {
          gv.clearGhost();
          hud.setStrength(strengthShare(state), 0);
          return;
        }
        const a: Action = item.action.kind === 'pushSetup' ? { kind: 'push', target: item.action.target, force: DEFAULT_FORCE } : item.action;
        previewFor(a);
      },
    );
  });

  // ---------- the force slider ----------

  const updateCast = () => {
    if (!casting) return;
    const p = previewFor({ kind: 'push', target: casting.target, force: casting.force });
    hud.updateCast(p.line, p.share, p.ok);
    // The target, the path and the landing spot must stay in sight while the slider is open.
    const points = [gv.screenOf(state, casting.target)];
    if (p.shove) {
      const { from, to } = p.shove;
      for (const u of [0.5, 1]) points.push(gv.screenOfGround(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u));
    }
    hud.avoidWithCast(points);
  };
  const openCast = (target: string) => {
    hud.closeMenu();
    casting = { target, force: DEFAULT_FORCE };
    const name = state.actors.find((a) => a.id === target)!.name;
    hud.openCast(
      `Push · air, at ${name}`,
      DEFAULT_FORCE,
      (f) => {
        if (casting) casting.force = f;
        updateCast();
      },
      () => casting && void run({ kind: 'push', target: casting.target, force: casting.force }),
      cancelCast,
      { at: knockoutForce(), label: 'knocks out' },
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
      void run({ kind: 'push', target: casting.target, force: casting.force });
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
      return { x: a.pos.x, y: a.pos.y, state: a.state };
    },
    intents: () => state.intents,
    /** Frames drawn since the view (re)started. */
    frames: () => gv.renderer.info.render.frame,
  };

  // ---------- opening ----------

  const opening = async () => {
    busy = true;
    refresh();
    for (const line of OPENING_LINES) await hud.say(line);
    hud.clearVoice();
    busy = false;
    refresh();
  };

  refresh();
  await hud.showCard({
    title: 'The Riverbank',
    sub: 'Earthseed · chapter one',
    body: [
      'War came to the farms by the old forest. You ran for the trees; your family ran for the river.',
      'You are Abel. You are eighteen, half-elf, and the gem on your chest has been warm all day.',
    ],
    button: 'Begin',
  });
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
