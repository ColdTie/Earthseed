# Handoff: restart around the core loop

Give this file to a new Claude Code session. It replaces the plan in CLAUDE.md where the two disagree. The user's own vision comes first: ask what they want before building.

## Why restart

The current build stacked systems on top of each other: wards, strain, fatigue, crisis beats, fuel, scrying and the object menu. Meanwhile the core loop never became fun, and the user reports the game no longer works in real play. Tests passed because they drove the engine through its API, not through real clicks.

## The game in one paragraph

You are a valley warden, a village mage. Magic is a craft like smithing, paid in your own strength. Wardens use it every day against fires and floods. You click a thing in the world and speak a sentence at it. Before you commit, a preview shows exactly what will happen and what it will cost your body. Only you have learned to borrow strength from living things, and that has a price.

## Encounters

Encounters are practical problems a village mage would face:

- a wildfire
- a flood
- a collapsed mine
- a fallen tree on the road
- a cart stuck in the river
- a feverish child
- now and then, raiders at the mill

Each lasts 4 to 6 turns and has several solutions. Each is scored on lives saved, energy left and life drawn. Fights are seasoning, not the main course.

## The core loop (build only this first)

1. **Click a thing:** a log, the river, a boulder, the air, a person.
2. **Speak a sentence:** verb, thing, where, how much. Example: *lift · the river · over the bridge · 3 m*.
3. **Read the preview:**
   - a ghost of the result in the world;
   - one plain line saying what happens;
   - the cost as a share of your body.
4. **Cast.** The world reacts visibly and stays changed: water lands, fire hisses out, the log rolls.

About eight verbs work on anything: move, lift, hold, heat, cool, shape, bind, sense. The world is the content. Every object carries physical properties (mass, material, temperature, state), so any verb on any thing has a cost priced by physics. Free typing parsed by Claude can come later.

## First slice

- One small scene and one crisis with at least three real solutions. For example, a burning cart next to a well and a creek: douse it, drag it clear, or cut a firebreak.
- The verbs that crisis needs, and nothing else.
- Leave out wards, enemies, initiative, strain, fatigue, scrying, fuel, beats and stars until the loop is fun.

## Working rules

- Work in one small, playable step at a time. After each push, give the user a three-line "try this" list.
- Check every step by playing in the browser with real mouse clicks and key presses (Playwright), at laptop size. Engine-API shortcuts don't count as a check.
- Ask before adding any system that isn't in the core loop. Put ideas in `NOTES.md`.

## Reuse from this repo (reference, not a requirement)

- `src/engine/cost.ts`: physics pricing (lift, throw, heat, phase change), and the body curve `anchor × (raw/anchor)^0.4` that makes a spell cost a felt 5–35% of the body.
- `src/engine/rng.ts`: the seeded RNG.
- `src/render/`: the isometric orthographic camera, the diorama tile, the low-poly props and the palette (`src/data/palette.ts`).
- `src/ui/outcome.ts`: plain-language preview lines ("lands on the wooden bridge", "puts out the fire").
- The current build is live at https://coldtie.github.io/Earthseed/ (branch `claude/optimistic-volta-sgxeY`).

## Likely causes of "it doesn't work" in the current build (unverified)

- After a cast the turn doesn't end, and you must press W. It looks stuck.
- Clicking a thing opens a menu instead of walking.
- The step-gated cast guide blocks Space until every step is filled in.
- Too many panels at once: the guide, the scenario panel, the forecast and the spell circle.
