# Instructions for the next session

You are starting a browser game over, around one core loop. These instructions override CLAUDE.md wherever the two conflict. Before planning, ask the user what they want; their vision comes first.

## What went wrong last time

- Systems got piled onto a loop that was never fun: wards, initiative, strain, fatigue, crisis beats, fuel, scrying, an object menu.
- Tests drove the engine through its API, so they passed while the real game was broken.
- Don't repeat either mistake.

## The game

You are a valley warden, a village mage. Magic is a craft like smithing, paid in your own strength. Wardens use it every day against fires and floods. Only you have learned to borrow strength from living things, and that has a price.

Encounters are practical problems:

- a wildfire
- a flood
- a collapsed mine
- a fallen tree on the road
- a cart stuck in the river
- a feverish child
- now and then, raiders at the mill

Each lasts 4 to 6 turns and has several solutions. Each is scored on lives saved, energy left and life drawn.

## The core loop

1. **Click a thing:** a log, the river, a boulder, the air, a person.
2. **Speak a sentence:** verb, thing, where, how much. Example: *lift · the river · over the bridge · 3 m*.
3. **Read the preview:**
   - a ghost of the result in the world;
   - one plain line saying what happens;
   - the cost as a share of your body.
4. **Cast.** The world reacts visibly and stays changed.

About eight verbs work on any thing: move, lift, hold, heat, cool, shape, bind, sense. Every object carries mass, material, temperature and state, so physics sets the cost of any verb on any thing. Free typing parsed by Claude can come later.

## Your first task: one playable slice

- One small scene and one crisis with at least three real solutions. Example: a burning cart beside a well and a creek. You can douse it, drag it clear, or cut a firebreak.
- Only the verbs that crisis needs.
- Leave out wards, enemies, initiative, strain, fatigue, scrying and stars.
- **Done means** a new player can open the page and solve the crisis three different ways using only the mouse, without reading instructions.

## How to work

1. Plan first: list the files, data and tests. Wait for approval.
2. Build in small playable steps. After each push, give the user a "try this" list of three lines or fewer.
3. Check every step in the browser with real mouse clicks and key presses (Playwright, laptop-sized window). Calls into the engine don't count as a check.
4. Keep game rules in pure, tested TypeScript, separate from rendering.
5. Ask before adding any system outside the core loop. Write ideas down in `NOTES.md` instead of building them.

## Worth reusing from the old build (optional)

These are in the old repo `ColdTie/Earthseed`:

- **Physics pricing:** `src/engine/cost.ts`. It covers lift, throw, heat and phase change, plus a body curve `anchor × (raw / anchor)^0.4` so that a spell costs a felt 5–35% of the body.
- **Seeded RNG:** `src/engine/rng.ts`.
- **Look:** the isometric orthographic camera, the diorama tile, the low-poly props and the palette (`src/render/`, `src/data/palette.ts`).
- **Preview lines:** `src/ui/outcome.ts`, which writes plain-language lines such as "lands on the wooden bridge" or "puts out the fire".
