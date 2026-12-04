# Earthseed

A short, turn-based story campaign about Abel, a half-elf farm boy whose magic, woken early by a gem with a voice in it, is paid for out of his own body.

The first playable slice is **The Riverbank**: Abel's family is pinned against a river by three soldiers.

The design and working rules live in [CLAUDE.md](CLAUDE.md). Ideas set aside for later are in [NOTES.md](NOTES.md).

## Commands

```bash
npm ci             # install pinned dependencies
npm run dev        # play
npm test           # unit tests
npm run e2e        # build, then play every route in a real browser with mouse clicks
npm run build      # typecheck + production build
```

**To just play:** run `npm run build`, then double-click `dist/index.html`. The build is one self-contained file. The root `index.html` only works through `npm run dev`; opened directly, it shows a blank page.

Dev URLs: `?view=abel` shows Abel on a turntable (`&pose=strike|push|walk`), `?view=models` the whole cast, `?fast` speeds up animation.

## Layout

- `src/engine/`: the rules. Pure TypeScript: fight, soldiers, shoves, body costs, previews.
- `src/data/`: tuning, the riverbank layout, dialogue, palette, look and timing, known routes.
- `src/render/`: Three.js scene, jointed figures (`models/`), poses (`anim.ts`), the game view.
- `src/ui/`: HUD, voice box, click menus, force slider, cards.
- `tests/`: Vitest unit tests and the browser playtest (`tests/e2e/playtest.mjs`).
