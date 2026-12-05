// Browser playtest: plays the riverbank and the night camp with real mouse clicks and key presses in a laptop-sized window.
// It reads where things are on screen from window.__game, but every move is a click, never an engine call.
// Run with: npm run e2e   (builds, then serves the build itself)
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const shots = join(root, 'playtest-shots');
mkdirSync(shots, { recursive: true });

function loadPlaywright() {
  const local = createRequire(join(root, 'package.json'));
  try {
    return local('playwright');
  } catch {
    const globalRoot = execSync('npm root -g').toString().trim();
    return createRequire(join(globalRoot, 'noop.js'))('playwright');
  }
}
const { chromium } = loadPlaywright();

const PORT = 5199;
const URL = `http://localhost:${PORT}/?fast`;

// The same routes as src/data/routes.ts, written as clicks.
const opening = [['pickUp'], ['strike', 'rearguard']];
const ROUTES = {
  river: [...opening, ['release'], ['walk', -0.64, -3.29], ['wait'], ['walk', 0.36, -5.02], ['push', 'sergeant', 0.62]],
  oak: [...opening, ['release'], ['walk', -0.2, -0.3], ['wait'], ['walk', 0.58, -1.47], ['wait'], ['push', 'sergeant', 0.5], ['strike', 'sergeant']],
  force: [...opening, ['release'], ['wait'], ['push', 'sergeant', 0.75]],
  branch: [...opening, ['walk', -0.11, -0.36], ['wait'], ['strike', 'sergeant']],
  collapse: [...opening, ['wait'], ['wait'], ['wait'], ['wait']],
};
const EXPECT = { river: 'won', oak: 'won', force: 'won', branch: 'won', collapse: 'lost' };

// The night, as in NIGHT_ROUTES: hide in the hollow behind the old oak until the gem seizes the mage,
// then put the young soldier to sleep (deeply, or only a doze) or let the hold run out; or stay by the fire.
const NIGHT_URL = `http://localhost:${PORT}/?fast&mission=night`;
const approach = [['walk', 2.0, -3.4], ['wait'], ['walk', 1.2, -4.0], ['wait'], ['wait'], ['wait']];
const NIGHT_ROUTES = {
  slept: [...approach, ['lend'], ['sleep', 'spearman', 0.8]],
  dozed: [...approach, ['wait'], ['sleep', 'spearman', 0]],
  broke: [...approach, ['wait'], ['wait'], ['wait']],
  caught: [['wait'], ['wait'], ['wait']],
};
const NIGHT_EXPECT = { slept: ['slept', 'Asleep till morning'], dozed: ['slept', 'Dozing'], broke: ['broke', 'He breaks free'], caught: ['caught', 'Seen'] };

const game = (page, fn, ...args) => page.evaluate(([f, a]) => window.__game[f](...a), [fn, args]);

async function clickAt(page, p) {
  await page.mouse.move(p.x, p.y, { steps: 4 });
  await page.mouse.click(p.x, p.y);
}

/** The "click" hint under a story line must never sit on its words. */
async function checkVoice(page) {
  const covered = await page.evaluate(() => {
    const text = document.querySelector('.voice .text');
    const next = document.querySelector('.voice .next');
    if (!text || !next) return null;
    const n = next.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(text);
    for (const r of words.getClientRects()) {
      const w = Math.min(r.right, n.right) - Math.max(r.left, n.left);
      const h = Math.min(r.bottom, n.bottom) - Math.max(r.top, n.top);
      if (w > 1 && h > 1) return text.textContent;
    }
    return null;
  });
  if (covered) throw new Error(`the click hint covers the line "${covered.slice(0, 60)}"`);
}

/** Click through story lines until the game is waiting for the player. */
async function settle(page) {
  for (let i = 0; i < 400; i++) {
    if (await page.locator('.card-wrap').count()) return;
    const busy = await game(page, 'busy');
    const voice = page.locator('.voice');
    if (await voice.count()) {
      await checkVoice(page);
      await page.keyboard.press('Enter');
    } else if (!busy) return;
    await page.waitForTimeout(80);
  }
  throw new Error('game never settled');
}

/** HUD boxes that must never sit on one another or run off the screen. */
const HUD_BOXES = ['.strength', '.turn', '.helpkeys', '.endturn', '.voice', '.menu', '.cast', '.tip'];

/** Fail if any two visible HUD boxes overlap (text over text), or one runs off the screen. */
async function checkHud(page, when) {
  const problems = await page.evaluate((sels) => {
    const shown = (el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05 && r.width > 0 && r.height > 0;
    };
    const boxes = sels.flatMap((s) => [...document.querySelectorAll(s)].filter(shown).map((el) => ({ s, el, r: el.getBoundingClientRect() })));
    const out = [];
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => {
        if (a.el.contains(b.el) || b.el.contains(a.el)) return;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 2 && h > 2) out.push(`${a.s} overlaps ${b.s}`);
      }),
    );
    for (const b of boxes) if (b.r.left < -1 || b.r.top < -1 || b.r.right > innerWidth + 1 || b.r.bottom > innerHeight + 1) out.push(`${b.s} runs off the screen`);
    // A drain's cost shows beside the percentage for a moment, then must fade out completely.
    const d = document.querySelector('.strength .delta');
    if (d && !d.classList.contains('show') && !d.getAnimations().length && parseFloat(getComputedStyle(d).opacity) > 0.05) out.push(`the cost "${d.textContent}" stays beside the strength`);
    return out;
  }, HUD_BOXES);
  if (problems.length) throw new Error(`HUD after ${when}: ${problems.join('; ')}`);
}

async function openMenu(page, thing) {
  const p = await game(page, 'screenOf', thing);
  await clickAt(page, p);
  try {
    await page.locator('.menu').waitFor({ timeout: 10000 });
  } catch (e) {
    await page.evaluate(([x, y]) => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true, button: 0 })), [p.x, p.y]);
    await page.waitForTimeout(300);
    const info = await page.evaluate(([x, y]) => ({ menuAfterSynthetic: document.querySelectorAll('.menu').length, log: window.__log.slice(-12), abel: window.__game.actor('abel'), busy: window.__game.busy(), top: document.elementFromPoint(x, y)?.className, tag: document.elementFromPoint(x, y)?.tagName }), [p.x, p.y]);
    throw new Error(`no menu for ${thing} at ${p.x | 0},${p.y | 0}: ${JSON.stringify(info)}`);
  }
}

async function step(page, s) {
  const [kind, a, b] = s;
  switch (kind) {
    case 'pickUp':
      await openMenu(page, 'branch');
      await page.click('.menu button[data-action="pickUp"]');
      break;
    case 'strike':
      await openMenu(page, a);
      await page.click('.menu button[data-action="strike"]');
      break;
    case 'release':
    case 'lend':
      await openMenu(page, 'abel');
      await page.click(`.menu button[data-action="${kind}"]`);
      break;
    case 'wait':
      await page.click('.endturn');
      break;
    case 'walk': {
      // If a figure hides the spot, turn the camera the way a player would.
      let at = await game(page, 'groundAt', a, b);
      for (let k = 0; k < 3 && (await game(page, 'thingAt', at.x, at.y)) !== 'ground'; k++) {
        await page.keyboard.press('e');
        await page.waitForTimeout(900);
        at = await game(page, 'groundAt', a, b);
      }
      await clickAt(page, at);
      await settle(page);
      const me = await game(page, 'actor', 'abel');
      if (Math.hypot(me.x - a, me.y - b) > 0.15) {
        const dbg = await page.evaluate(([x, y]) => ({ log: window.__log.slice(-6), thing: window.__game.thingAt(x, y), menu: document.querySelectorAll('.menu').length, busy: window.__game.busy() }), [at.x, at.y]);
        throw new Error(`walked to ${me.x.toFixed(2)},${me.y.toFixed(2)}, not ${a},${b} ${JSON.stringify(dbg)} at ${JSON.stringify(at)}`);
      }
      break;
    }
    case 'push':
    case 'sleep': {
      await openMenu(page, a);
      await page.click(`.menu button[data-action="${kind}"]`);
      const slider = page.locator('.cast input[type=range]');
      await slider.click();
      await page.keyboard.press('Home');
      for (let k = 0; k < Math.round(b * 100); k++) await page.keyboard.press('ArrowRight');
      await page.screenshot({ path: join(shots, `${kind}-${a}.png`) });
      await checkHud(page, `aiming ${kind} at ${a}`);
      await page.keyboard.press('Space');
      // While its cost shows beside the strength.
      await page.waitForTimeout(250);
      await checkHud(page, `casting ${kind} at ${a}`);
      if (kind === 'sleep') {
        // Once he is down, before the gem speaks over it.
        await page.locator('.voice').waitFor({ timeout: 15000 });
        await page.screenshot({ path: join(shots, `asleep-${b < 0.5 ? 'doze' : 'deep'}.png`) });
      }
      break;
    }
  }
  await page.waitForTimeout(60);
  await settle(page);
  await checkHud(page, kind);
}

async function playRoute(browser, name, viewport = { width: 1366, height: 800 }, label = name) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => {
    window.__log = [];
    for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'])
      addEventListener(t, (e) => window.__log.push(`${t}:${e.target.tagName}.${e.target.className}:${e.button}:${e.buttons}`), true);
  });
  await page.goto(URL);
  await page.locator('.card button').click();
  await settle(page);
  for (const [i, s] of ROUTES[name].entries()) {
    if (await page.locator('.card-wrap').count()) break;
    try {
      await step(page, s);
    } catch (e) {
      await page.screenshot({ path: join(shots, `${label}-fail.png`) });
      throw new Error(`step ${i} ${JSON.stringify(s)}: ${e.message.split('\n')[0]}${errors.length ? '\n' + errors.join('\n') : ''}`);
    }
  }
  await page.locator('.card-wrap').waitFor({ timeout: 5000 });
  const beat = await game(page, 'beat');
  await page.screenshot({ path: join(shots, `${label}-end.png`) });
  await page.close();
  if (errors.length) throw new Error(`${name}: page errors:\n${errors.join('\n')}`);
  if (beat !== EXPECT[name]) throw new Error(`${name}: expected ${EXPECT[name]}, got ${beat}`);
}

/** The words in the hover tip over a thing, or over a ground point. */
async function tipOver(page, p) {
  await page.mouse.move(p.x + 1, p.y + 1, { steps: 3 });
  await page.mouse.move(p.x, p.y, { steps: 2 });
  await page.waitForTimeout(150);
  return (await page.locator('.tip').allTextContents()).join(' ');
}

/**
 * The night camp: the gem wakes Abel, then he hides from the lantern or is seen. Hidden, he waits
 * out the approach until the gem seizes the mage; then he puts the young soldier to sleep or lets the
 * hold run out. Along the way the hover tips say how well a spot hides him and how long the mage is
 * held, the men offer no menu while Abel hides, and the end card fits the ending.
 */
async function playNight(browser, name) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(NIGHT_URL);
  const intro = await page.locator('.card h1').textContent();
  if (intro !== 'The Night Camp') throw new Error(`the night opens on "${intro}"`);
  await page.locator('.card button').click();
  await settle(page);
  if ((await game(page, 'beat')) !== 'hiding') throw new Error(`after waking, the beat is ${await game(page, 'beat')}`);
  const turn = await page.locator('.turn').textContent();
  if (!/Turn 1/.test(turn)) throw new Error(`the first night turn reads "${turn}"`);
  // The men can be pointed at, but there is nothing to do to them.
  const mageTip = await tipOver(page, await game(page, 'screenOf', 'mage'));
  if (!/mage/i.test(mageTip)) throw new Error(`hovering the mage says "${mageTip}"`);
  await clickAt(page, await game(page, 'screenOf', 'spearman'));
  await page.waitForTimeout(200);
  if (await page.locator('.menu').count()) throw new Error('the young soldier offers a menu while Abel hides');
  const checks = [];
  const hides = name !== 'caught';
  for (const [i, s] of NIGHT_ROUTES[name].entries()) {
    if (await page.locator('.card-wrap').count()) break;
    try {
      if (hides && i === 0) {
        const tip = await tipOver(page, await game(page, 'groundAt', s[1], s[2]));
        if (!/Out of the light/.test(tip)) throw new Error(`hovering the first spot says "${tip}"`);
        checks.push('dark');
      }
      if (hides && i === 4) {
        const tip = await tipOver(page, await game(page, 'screenOf', 'abel'));
        if (!/Hidden behind the old oak/.test(tip)) throw new Error(`hovering Abel in the hollow says "${tip}"`);
        await page.screenshot({ path: join(shots, 'night-hollow.png') });
        checks.push('shade');
      }
      if (hides && i === approach.length) {
        // The men reached the fire unseen: the gem holds the mage, and the turn bar counts it down.
        if ((await game(page, 'beat')) !== 'holding') throw new Error(`at the fire the beat is ${await game(page, 'beat')}, not holding`);
        const bar = await page.locator('.turn').textContent();
        if (!/the gem holds him: 3 turns/.test(bar)) throw new Error(`the turn bar reads "${bar}"`);
        const held = await tipOver(page, await game(page, 'screenOf', 'mage'));
        if (!/held by the gem, 3 turns left/.test(held)) throw new Error(`hovering the held mage says "${held}"`);
        await openMenu(page, 'spearman');
        const sleep = await page.locator('.menu button[data-action="sleep"]').textContent();
        if (!/huleth/.test(sleep)) throw new Error(`the sleep spell reads "${sleep}"`);
        await page.keyboard.press('Escape');
        await page.screenshot({ path: join(shots, 'night-hold.png') });
        checks.push('hold');
      }
      if (name === 'caught' && i === 2) {
        const tip = await tipOver(page, await game(page, 'screenOf', 'abel'));
        if (!/light will reach you/.test(tip)) throw new Error(`hovering Abel by the fire says "${tip}"`);
        await page.screenshot({ path: join(shots, 'night-fire.png') });
        checks.push('litNext');
      }
      await step(page, s);
    } catch (e) {
      await page.screenshot({ path: join(shots, `night-${name}-fail.png`) });
      throw new Error(`step ${i} ${JSON.stringify(s)}: ${e.message.split('\n')[0]}${errors.length ? '\n' + errors.join('\n') : ''}`);
    }
  }
  await page.locator('.card-wrap').waitFor({ timeout: 5000 });
  const beat = await game(page, 'beat');
  const title = await page.locator('.card h1').textContent();
  await page.screenshot({ path: join(shots, `night-${name}-end.png`) });
  await page.close();
  if (errors.length) throw new Error(`${name}: page errors:\n${errors.join('\n')}`);
  const [wantBeat, wantTitle] = NIGHT_EXPECT[name];
  if (beat !== wantBeat) throw new Error(`${name}: expected ${wantBeat}, got ${beat}`);
  if (title !== wantTitle) throw new Error(`${name}: the card says "${title}", not "${wantTitle}"`);
  if (checks.length !== (hides ? 3 : 1)) throw new Error(`${name}: only checked ${checks.join(', ')}`);
}

/** Winning the riverbank, "Go on" leads into the night camp. */
async function checkHandoff(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.locator('.card button').click();
  await settle(page);
  for (const s of ROUTES.force) {
    if (await page.locator('.card-wrap').count()) break;
    await step(page, s);
  }
  await page.locator('.card-wrap').waitFor({ timeout: 5000 });
  if ((await game(page, 'beat')) !== 'won') throw new Error(`the riverbank ended ${await game(page, 'beat')}`);
  await Promise.all([page.waitForEvent('load'), page.locator('.card button', { hasText: 'Go on' }).click()]);
  if (!/mission=night/.test(page.url())) throw new Error(`"Go on" went to ${page.url()}`);
  const title = await page.locator('.card h1').textContent();
  if (title !== 'The Night Camp') throw new Error(`"Go on" opened "${title}"`);
  await page.locator('.card button').click();
  await settle(page);
  if ((await game(page, 'mission')) !== 'night' || (await game(page, 'beat')) !== 'hiding') throw new Error('the night did not start');
  await page.close();
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
}

/**
 * After the first blow the young soldier runs off the tile: he can no longer be seen, pointed at
 * or clicked. The sergeant holds for a turn, then telegraphs his charge, and the push is taught.
 */
async function checkRunner(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.locator('.card button').click();
  await settle(page);
  const stood = await game(page, 'screenOf', 'spearman');
  const before = await game(page, 'thingAt', stood.x, stood.y);
  if (before !== 'spearman') throw new Error(`before the fight the young soldier's spot shows ${before}`);
  for (const s of opening) await step(page, s);
  const runner = await game(page, 'actor', 'spearman');
  if (runner.state !== 'fled') throw new Error(`the young soldier is ${runner.state}, not fled`);
  const after = await game(page, 'thingAt', stood.x, stood.y);
  if (after === 'spearman') throw new Error('the young soldier can still be clicked where he stood');
  await page.mouse.move(stood.x, stood.y, { steps: 4 });
  await page.waitForTimeout(200);
  const tips = await page.locator('.tip').allTextContents();
  if (tips.some((t) => /young soldier/i.test(t))) throw new Error(`hovering his old spot still says "${tips.join(' ')}"`);
  const hold = await game(page, 'intents');
  if (hold.length !== 1 || hold[0].actor !== 'sergeant' || hold[0].kind !== 'threaten') throw new Error(`turn 1 should be the sergeant holding, not ${JSON.stringify(hold)}`);
  await page.screenshot({ path: join(shots, 'runner-gone.png') });
  await step(page, ['release']);
  await step(page, ['wait']);
  const charge = await game(page, 'intents');
  if (!(charge.length === 1 && charge[0].rush === true)) throw new Error(`turn 2 should open on the charge, not ${JSON.stringify(charge)}`);
  await openMenu(page, 'sergeant');
  if (!(await page.locator('.menu button[data-action="push"]').count())) throw new Error('the push is not offered against the charge');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: join(shots, 'charge.png') });
  await page.close();
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
}

/** One mouse-wheel notch zooms by LOOK.camera.zoomStep (1.07) and the opposite notch undoes it. */
async function checkZoom(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL);
  await page.locator('.card button').click();
  await settle(page);
  await page.mouse.move(683, 380);
  const start = await game(page, 'zoom');
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(100);
  const zoomedIn = await game(page, 'zoom');
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(100);
  const back = await game(page, 'zoom');
  await page.close();
  const step = zoomedIn / start;
  if (Math.abs(step - 1.07) > 1e-6) throw new Error(`one wheel notch zoomed by ${step.toFixed(4)}, not 1.07`);
  if (Math.abs(back - start) > 1e-9) throw new Error(`the opposite notch left the zoom at ${back}, not ${start}`);
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
}

/** With no WebGL at all, the page says so and offers a retry: it is never blank. */
async function checkNoWebgl(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/i.test(type) ? null : get.call(this, type, ...rest);
    };
  });
  await page.goto(URL);
  const card = page.locator('.card-wrap.fault');
  await card.waitFor({ timeout: 5000 });
  const title = await card.locator('h1').textContent();
  if (title !== 'The view could not start') throw new Error(`the card says "${title}"`);
  if (await page.locator('.strength').count()) throw new Error('the HUD shows behind the card');
  await page.waitForTimeout(500); // let the card finish fading in, for a clear record
  await page.screenshot({ path: join(shots, 'no-webgl.png') });
  // Try again reloads the page, which says the same again.
  await Promise.all([page.waitForEvent('load'), card.locator('button', { hasText: 'Try again' }).click()]);
  await page.locator('.card-wrap.fault').waitFor({ timeout: 5000 });
  await page.close();
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
}

/** If the browser takes the 3D view away mid-game, a card says so; once the view is back, the card goes and play goes on. */
async function checkLostView(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.locator('.card button').click();
  await settle(page);
  if (!((await game(page, 'frames')) > 0)) throw new Error('the view never drew');
  await page.evaluate(() => {
    window.__lose = document.querySelector('#stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
  });
  const card = page.locator('.card-wrap.fault');
  await card.waitFor({ timeout: 6000 });
  const title = await card.locator('h1').textContent();
  if (title !== 'The view stopped') throw new Error(`the card says "${title}"`);
  await page.screenshot({ path: join(shots, 'lost-view.png') });
  await page.evaluate(() => window.__lose.restoreContext());
  await card.waitFor({ state: 'detached', timeout: 5000 });
  const drawn = await game(page, 'frames');
  await page.waitForTimeout(600);
  if (!((await game(page, 'frames')) > drawn)) throw new Error('the view did not draw again once it was back');
  await step(page, ['pickUp']);
  await page.close();
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
}

// Test the production build, served as it would be.
execSync(`${join(root, 'node_modules', '.bin', 'vite')} build --logLevel error`, { cwd: root, stdio: 'inherit' });
const server = spawn(join(root, 'node_modules', '.bin', 'vite'), ['preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'pipe' });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && resolve());
  server.on('exit', () => reject(new Error('dev server exited')));
});

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;
const only = process.argv[2];
const CHECKS = {
  ...Object.fromEntries(Object.keys(ROUTES).map((name) => [name, () => playRoute(browser, name)])),
  // The shortest win again on a phone-sized screen, where the HUD stacks.
  'branch@phone': () => playRoute(browser, 'branch', { width: 390, height: 844 }, 'branch-phone'),
  runner: () => checkRunner(browser),
  ...Object.fromEntries(Object.keys(NIGHT_ROUTES).map((name) => [`night-${name}`, () => playNight(browser, name)])),
  handoff: () => checkHandoff(browser),
  zoom: () => checkZoom(browser),
  'no-webgl': () => checkNoWebgl(browser),
  'lost-view': () => checkLostView(browser),
};
for (const [name, check] of Object.entries(CHECKS)) {
  if (only && name !== only) continue;
  const t0 = Date.now();
  try {
    await check();
    console.log(`✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}: ${e.message}`);
  }
}
// A look at Abel for the record.
const page = await browser.newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`http://localhost:${PORT}/?view=abel&yaw=0.45&shell=0`);
await page.waitForTimeout(1500);
await page.screenshot({ path: join(shots, 'abel.png') });
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
