# Notes for later

Ideas and loose ends kept out of the current slice. The old prototype's notes are in git history.

## Next session: start here

- **Branch:** all recent work is on `claude/nifty-einstein-5cp3n6`, 68 commits ahead of the default branch and not merged. Start from it.
- **State:** The Riverbank plays start to finish. `npm test` (83 unit tests) and `npm run e2e` (8 browser checks) pass.
- **Published page:** a private artifact, slug `9c25104a-d877-4f4f-82ac-964740584953`. After each change, run `npm run build` and republish `dist/index.html` to that slug.

### Asked for, not built yet (The Riverbank)

1. **Slower zoom:** each mouse-wheel notch zooms 30% less: the step goes from `1.1` to `1.07` in `src/main.ts` and moves into `LOOK.camera`.
2. **The gem's wording:** `LINES.released` says "you have stopped bleeding". The gem means Abel's strength no longer drains into the ward, so reword it, for example "the ward no longer drinks from you".
3. **The soldiers take Abel for a Rider:** after the first warded blow they no longer shout "Witch-blood!" (`LINES.soldiersTurn`). One soldier flees off the tile and the other rushes Abel. The gem teaches the push at that moment, and a hard push knocks the rusher out.
   - Needs: flee and rush moves in the engine; a fled soldier counts as gone for the win; a new trigger for the push lesson; new lines; new routes (`src/data/routes.ts`, the route tests and the browser playtest); and the mission text in `CLAUDE.md`.
   - Settle first: which soldier runs (suggestion: the spearman panics and the sergeant rushes). Does the runner escape for good? Suggestion: yes, and he raises the alarm that starts the forest chapter.

## Story and missions

- **Mission 1, The Hollow:** sneak across the farm; soldiers and bandits with vision cones; Abel's concealment veil triggers by accident when cornered, and drains him while held. Teaches "magic happens before you understand it".
- **The road to town (8 km):** the forest chapter comes next; ideas below.
- **The voice in the gem:** a newborn dragon, killed by soldiers the moment it hatched; its mind lives on in the stone. It tells Abel in the forest chapter.
- **Reunion scene:** Abel could walk to his family at the win instead of a card over the scene.
- **The first kill:** consider a quiet beat afterwards (sound falls away, the gem dims) so killing never feels routine.

## The forest chapter (ideas, nothing decided)

Deep in the old forest, Abel and his family are split up. They had agreed to meet in the town, so he goes on alone. There the voice reveals what it is, lends him strength, lets him sense what is around him and teaches him some basic magic.

- **How they split up (pick one):**
  - *The alarm (suggested):* the soldier who fled the riverbank comes back that night with a hunting party and hounds. The family slips downstream while Abel draws the hounds away: "The town. The east gate. Don't wait for us." The riverbank's ending causes the forest's trouble.
  - *The ford:* a swollen stream takes Abel's footing and carries him off alone. The river he used as a weapon turns on him.
  - *Smoke:* soldiers set fire to the undergrowth to flush them out; in the smoke the family goes one way and Abel the other.
- **The reveal:** alone at night, nearly out of strength, Abel is lent strength by the gem unasked. It is the first time it gives instead of takes. Then it tells him plainly: it hatched, lived minutes and was killed, and its mind went into the stone. It woke his magic early because it needed someone to carry it.
- **What the gem adds:**
  - *Lend:* a second bar, the gem's own store. Spells can draw on it, but it refills only while Abel rests. Spending it dims the gem and fades its voice, so the cost falls on a creature the player cares about.
  - *Sight:* a cheap action that shows hidden soldiers, hounds and animals through the trees as faint glows, with their next move, for one turn.
- **Basic magic it can teach,** one per set-piece and priced from physics like the push:
  - *Lift:* raise a fallen trunk to bridge a ravine (m·g·h).
  - *Light:* a small glow to find the trail (power × time); it also shows Abel to the hounds.
  - *Warmth:* dry off after a crossing or keep from freezing (m·c·ΔT); costly for what it does.
  - *Hush:* muffle his steps past a camp, paid per metre.
- **Possible set-pieces,** each a small tile like the riverbank:
  1. *The split:* hounds and torches close in. Push and the stream break the trail, and the family gets away.
  2. *The night:* no fight. The reveal, then Lend and Sight, tried on a wolf drawn by the blood.
  3. *The ravine:* lift a trunk across the gorge before a patrol arrives. Abel alone cannot afford it, so the gem's store matters.
  4. *The forest edge:* two soldiers watch the road to town. Sneak past (Sight, Hush) or fight. The town's lights show beyond, with no sign of the family yet.
- **To decide:**
  - The gem-mind's name. The design keeps names from books out of the game, so it needs a word of our own (for example *heartstone*), not the books' term.
  - Is Lend a second bar, or a refill between scenes?
  - One map or several short ones?
  - Where it sits: the design plans The Hollow as mission 1, before the riverbank. Build the forest first?

## The riverbank

- **Balance:** strength was raised to 150 kJ after playtests ended near 14%; a run that follows the gem now wins near 45%. The branch route (never turning the ward off) is viable but the costliest. Watch playtests: if it feels too easy, raise `shellUpkeep`.
- **Push direction is always straight away from Abel.** Positioning is the puzzle. A "pull" or aimed push would be a new verb: ask first.
- **Soldiers don't use the river or trees against Abel.** They only advance and swing.
- **Clicks on figures win over the ground under them.** Q/E rotation solves hidden spots; a held key to force "walk here" might help.
- **The camera fits the whole tile.** Figures are small on a laptop; consider a closer default zoom that follows Abel.
- **From the two-run playtest, not fixed yet:**
  - A click menu can open over the thing you clicked.
  - Abel walks through fallen bodies; walks have no collision.
  - Two soldiers who commit to the same spot stack their red rings into one.
  - Story lines that move on by themselves are easy to miss; consider a short log or a longer hold.

## Tech

- **Bundle** is about 650 kB (three.js). Fine for now.
- **Browser playtest** runs in software WebGL. After every step it fails if any two HUD boxes overlap or one runs off the screen, and on every story line if the click hint covers its words. The shortest win also runs on a phone-sized screen.
- **The backdrop** (cloud sea, forest far below, waterfall) costs about a third of each frame in software WebGL, which slows the playtest; on a real GPU it is negligible.
- **Start-up never leaves a blank page.** WebGL is tried with plainer settings if the first fail; if none open, a card gives the browser's reason and a Try again button. If the browser takes the view away mid-game, a card offers a reload and leaves by itself when the view returns. Shaders compile after the first paint, and large high-density screens draw within a pixel budget (`LOOK.render`). The browser playtest checks both cards.
