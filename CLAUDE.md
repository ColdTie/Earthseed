# CLAUDE.md

## Read first

The design below is the source of truth for story, rules, look and the order of work. If a request conflicts with it, ask before deviating. The old wards-and-runes duel prototype was retired; it lives in git history only.

## How we work

- Before planning, ask the user what they want; their vision comes first. Then plan one slice: files, data and tests. Wait for approval before writing code.
- Build in small playable steps. After each push, give the user a "try this" list of three lines or fewer.
- Check every step in the browser with real mouse clicks and key presses (`npm run e2e`, laptop-sized window). Calls into the engine don't count as a check.
- Leave the game runnable and all tests passing at the end of every session.
- Ask before adding any system outside the core loop. Note ideas in `NOTES.md` instead of building them.

## Architecture rules

- `src/engine/`: all game rules. Pure TypeScript. Never import Three.js or DOM APIs here.
- `src/render/`: Three.js scene, camera, models, animation and effects. Reads engine state and plays its events; never decides rules.
- `src/ui/`: HUD, voice box, click menus, force slider, cards. Text and numbers only; rules come from the engine.
- `src/data/`: tuning numbers, each mission's arena, dialogue, palette, presentation timing, known routes.
- All randomness goes through one seeded RNG so hidden rolls are reproducible in tests.

## Code standards

- TypeScript strict mode.
- Vitest tests for every engine function, including edge cases (draining into collapse, a ward left on, a shove into the river, a tree or another man).
- Energy is joules internally; the UI shows it as a share of Abel's body.
- No magic numbers in rules; tuning values live in `src/data/tuning.ts`, look and timing in `src/data/look.ts`.

## Commands

- `npm run dev`: start the dev server (`?mission=night` for the night camp, `?view=models` or `?view=abel` for the model turntable, `?fast` for quick animations)
- `npm test`: unit tests
- `npm run e2e`: build, then play every route in a real browser with mouse clicks
- `npm run build`: typecheck and production build

---

# Earthseed: design

A short, turn-based story campaign about a young mage whose magic is paid for out of his own body. Personal project, not for sale.

## 1. Story

- **Abel**, 18, half-elf and half-human, lives on a farm at the edge of a magical forest. A large gemstone woke his magic years before it would normally come in (around 21). A mind is bound inside the gem. At first it is only "a voice from the stone"; at the night camp it says what it is: a dragon, killed the hour it hatched.
- The world is about a century after a tyrant king fell. There is still war; there is always war. The setting is implied, never named: no names, places or characters from any book.
- War reaches the farms. Abel's family (Father, Mother and his sister Mira) are separated from him. **The campaign goal is to reach a town about 8 km east.**

### Missions

1. **The Hollow** (planned): sneak across the farm past bandits and soldiers. Cornered, Abel conceals himself with magic by accident; holding the veil drains him.
2. **The Riverbank** (built, playable now): the family is pinned against the river by three soldiers. Abel grabs a fallen branch; his magic wraps it in a ward on its own and the first blow kills. The young soldier takes him for a Rider and runs into the trees; he gets away and will bring others. The voice teaches Abel to turn the ward off (he keeps the branch). When the sergeant charges, it teaches him to push the air itself.
3. **The Night Camp** (being built; the approach and the gem's hold play now): east of the river the family sleeps in a hollow among old oaks. The gem wakes Abel: it feels a mage coming from the west, with the young soldier and his lantern ahead of him. It tells Abel to hide behind a tree and wait. When the men reach the fire, the gem seizes the mage mind to mind and, in that fight, says what it is. While it holds him, it teaches Abel the word to put the young soldier to sleep. Next (not built yet), Abel goes after the mage, and the gem distracts him so his wards drop for Abel's blow.
4. **The road to town** (later).

## 2. Pillars

1. **Magic costs the body.** Every spell is priced from physics, squeezed onto the body by a curve, and paid from one strength bar.
2. **Clever beats strong.** The river, the trees and the other soldier are better weapons than force.
3. **Learned in the moment.** New magic arrives through the gem's voice, in the middle of a scene, never through a manual.
4. **Readable and tactile.** Click a thing, see what will happen, cast.

## 3. Core loop

1. **Click a thing:** the branch, Abel, a soldier, the ground.
2. **Pick what to do:** a small menu offers only what makes sense, each with a plain preview line and its cost.
3. **Read the preview:** a ghost of the result in the world (walk path, shove path, landing spot), one plain line, the cost as a share of Abel's body.
4. **Cast.** The world reacts and stays changed.

## 4. Rules

### The Riverbank

- **Turns.** Abel may walk up to 3 m, then act: strike or push (ends the turn), or end the turn. Picking up the branch, walking and turning the ward off don't end it.
- **Soldiers telegraph.** Each soldier commits to a move before Abel's turn: a red ring where his sword will land, or an amber arrow where he will advance. Step out of the ring and the blow misses.
- **The charge.** After the first blow the sergeant holds for a turn, then charges: up to 6 m in one move, drawn as an unbroken line instead of dashes. Trees still block him. After the charge he takes ordinary steps.
- **Strength.** One bar. Sword hits, swings, spells and the ward all drain it. Zero is collapse (retry from the first fight turn).
- **The warded branch.** The accidental ward costs a lot to form and keeps draining every turn until turned off. Abel keeps the branch either way. A warded blow drops a man; a bare blow only staggers him.
- **Push · voreth.** Pushes the air itself. Range 7 m. The slider sets launch speed; cost is ½mv² × waste, through the body curve. Outcomes: shoved, knocked flat, slammed into a tree (dazed), thrown into another soldier (both dazed), into the river (swept away), over the edge. A blast hard enough (launch speed 7 m/s or more, marked on the slider) knocks the man out cold wherever he lands; softer, he is only knocked flat and gets up.
- **Dazed.** Down for a round; any blow then knocks him out.
- **Ways to win:** the river, the oak, one hard push, or the branch kept warded (costliest). See `src/data/routes.ts`.

### The Night Camp: the approach

- **Waking.** Abel and his family start asleep. The gem wakes Abel and tells him where the men come from; the family sleeps on.
- **Turns.** Abel may walk up to 3 m, then end the turn. No magic, no blows: the mage would feel it. Each turn the men walk one stop along the deer track toward the fire; the gem feels the rest of their way (shown in teal).
- **The lantern.** The young soldier's lantern lights the ground within 6 m of him. Tree trunks throw shadows away from it; bodies don't. Before the men move, a dashed outline shows where the light will fall next.
- **Seen.** If the light is on Abel when he stops walking, or when the men stop, the young soldier sees him and the fight starts. Until the fight is built, the night ends there on a card.
- **Hidden.** If the men reach the fire without seeing him, the gem seizes the mage (below).
- **Reading cover.** Hovering the ground or Abel says: in the light, the light will reach you, hidden behind a tree, or out of the light. See `NIGHT_ROUTES` in `src/data/routes.ts`.

### The Night Camp: the hold

- **The hold.** At the fire the gem seizes the mage mind to mind and holds him 3 turns, counted down on the turn bar. It says it is a dragon and teaches the word for sleep. The mage stands rigid; the young soldier stands by the fire with his lantern.
- **Turns.** Abel may walk up to 3 m, then cast or end the turn. Each turn the hold weakens by one. The lantern still sees: if its light is on Abel, the young soldier sees him and the hold breaks.
- **Sleep · huleth.** Cast from where he stands at the young soldier, within 7 m. The slider sets how far the spell shifts the warmth of the blood in his head, 0.3 to 1.0 degrees; cost is m·c·ΔT × waste, through the body curve. About 9% of Abel for a doze (a few turns, ⌊ΔT × 7⌋), 15% to sleep till morning (0.8 degrees, marked on the slider). Asleep, he sets his lantern down beside him.
- **Lend the gem strength.** Click Abel: 10% of his body (15 kJ) holds the mage one turn longer. Once a turn; it doesn't end the turn.
- **Endings for now.** Asleep ("Asleep till morning" or "Dozing"), the hold running out ("He breaks free") and being seen ("Seen") end on cards until the mage fight is built.

### Words

- Spells are cast with intention and a word in an old tongue the gem teaches when Abel needs it. Menus show the word, and Abel says it as he casts. The tongue is our own invention: no words from any book, and the user can rename any word in `src/data/words.ts`.
- **voreth** (drive): the push. **ileth** (let go): turning the ward off. **huleth** (sleep): the sleep spell. The riverbank's first ward has no word: it forms by accident.

## 5. Look

- Low-poly floating diorama tile with its soil edge, soft warm light, muted colours, isometric orthographic camera (Q/E rotate, wheel zoom).
- Around it: a sea of cloud just below and, far beneath, the old forest and its river in a cream haze. The tile's river spills off its edge as a waterfall. The backdrop is never clickable and never hides the tile.
- Palette: olive greens, pale stone, icy blue water, cream haze. Magic is teal.
- Figures are jointed and animated (idle, walk, strike, cast, fall). **Mages look like mages, not wizards:** no pointed hats, no staffs, no robe cones.
- **Abel:** lean, jaw-length tousled chestnut hair, pointed half-elf ears, linen shirt, moss tunic, deep-teal hooded mantle, satchel, bracers, wrapped boots, and a large faceted teal gem on a cord that glows with his strength.
- Soldiers: kettle helm, mail coif, padded coat under a faded crimson tabard. Family: each with their own silhouette.
- **The mage:** a war-mage, not a wizard. Short dark hair going grey, a trimmed beard, a long dark coat split to the knee with a high collar, a harness with pouches, bracers and gloves, tall boots. No hat, no staff.
- **Night:** a cold high moon, the banked fire, and the lantern's warm pool of light on the ground with its shadows cut out. The far world goes blue-black. A tree's crown fades while someone, or the pointer, is behind it.
- **The gem's hold:** teal threads from Abel's gem to the mage's head, drawn over everything, brighter the longer the hold can last and flickering on its last turn. The held mage presses his hands to his head. A spell's word rises from Abel in teal as he casts.

## 6. Tech

- TypeScript, Vite, Three.js, Vitest, Playwright (pre-installed) for the browser playtest.
- Models are built from simple geometry in code.
- Seeded RNG for hidden rolls (sword harm).

## 7. Later (not now)

Drawing life from living things, saved sigils and free spell wording, Abel's own mind duels. See `NOTES.md`.
