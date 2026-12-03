# New direction

Agreed with Steve after playtesting. Where this file conflicts with the current spec in CLAUDE.md, **this file wins**, and the spec should be rewritten to match it.

## The problem

Heating metal and throwing rocks is boring. The game should reward creativity and problem solving.

**Why it's boring: every choice is judged by the same number, damage.** When every spell is scored as harm per joule spent, the player's real job is to find the most efficient attack and repeat it. That's optimization, not creativity. The enemy AI makes it obvious by spamming its best move. Heated metal and thrown rocks aren't the problem in themselves; they're just the current winners of a damage spreadsheet. Any new spell would become the next row in that spreadsheet.

Creativity in games usually comes from three things this game mostly lacks:
1. **Things that interact with each other**, not just with you. Fire spreads to the bridge, water puts it out, ice makes things slide, wind carries smoke. Combos you discover rather than calculate.
2. **Goals other than "reduce their number to zero".** Escape, protect someone, cross the river, capture without harm, stop a flood.
3. **Situations you haven't seen before**, so the best answer isn't the same every time.

## Steve's answers

- **Best moments:** a clever combo, inventing a spell, outwitting a mind.
- **Core loop:** all three, eventually.
- **Touchstones, in priority order:** **Inheritance Cycle**, then **Breath of the Wild**, then **Scribblenauts**.
- **Energy:** hide the math. The unit is the **vael** (1 vael = 0.1 MJ = 100 kJ). Joules stay internal.
- **Wards are rules.**
- **Order of work:** write the direction first, then a prototype.

## Inheritance: magic as careful wording, with real danger

In the books, magic is just words, but the words do *exactly* what they say, and a careless spell can kill you.

- **A spell does exactly what it says, and that is the danger.** You cast "stop water" meaning the splash near you, and the whole river stops. The cost is enormous, you collapse, and the bridge is swept away when the river starts again. The game warns you, but it won't save you from your own wording.
- **Wards are rules you can find holes in.** The Wildcaster's ward says "nothing thrown touches me", so you don't throw anything. You *lift* river water above him and let go. That isn't a throw: it's water falling. Fights become lawyering the enemy's wards.
- **Names have power.** Learn an enemy's true name through scrying or a mind duel, and some of your spells skip their wards entirely. This is late-game and rare.
- **Drawing life is the temptation.** You're out of energy and the bridge is collapsing with villagers on it. The pine tree beside you is full of life. Do you take it?

## Breath of the Wild: a world that reacts by itself

The arena stops being a backdrop and becomes a chemistry set where things affect each other, not just you.

- **Fire spreads.** Heat the dry grass on the enemy's bank and the fire creeps toward their houses on its own. Now they're spending turns saving their village instead of attacking you.
- **Water and ice change shape.** Freeze a strip of the river and you can walk across where there's no bridge. Thaw it under the enemy and they fall in.
- **Steam and smoke hide things.** Boil the rain barrel and a cloud drifts over the bridge. Enemies can't target what they can't see, and you can slip past.
- **Wind carries everything.** Push air at the fire and it races toward the enemy. Push air at the smoke and it clears.
- **Gravity does work for free.** A boulder at the top of a slope only needs a nudge. A cheap spell in the right place beats an expensive one in the wrong place.

## Scribblenauts: invent your own magic

The rune grammar becomes your toolbox. Any verb works on any target, so you can write solutions nobody designed.

- **"cool air slowly"** makes a lingering fog bank.
- **"lift water"** makes a wall of water that blocks fire and arrows.
- **"push fire"** steers flames.
- **"heat stone slowly"** makes a hot plate the enemy won't step on.
- **You discover a combination, name it, and it becomes your signature spell.** The physics cost keeps it honest: anything you can describe, you can try, if you can pay for it.

## Put together

- **The world reacts** (Breath of the Wild).
- **Your runes are a language you write in** (Scribblenauts).
- **Your opponents are minds behind rule-shaped wards that you outwit** (Inheritance).

**Damage stops being the score.** Each encounter has a situation and a goal: hold the bridge, get the villagers across, make the Wildcaster flee, win the duel. Steve's three favourite moments then arrive naturally:

- **A clever combo** comes from the world reacting.
- **Inventing a spell** comes from the rune language.
- **Outwitting a mind** comes from finding the hole in a ward or reading intent.

## Energy in vael

A real person holds about 8 MJ of stored energy. Bigger, real-world-sized numbers let magic be grander: moving water, heating air, toppling trees.

- 1 vael = 0.1 MJ (100 kJ).
- The player holds about **80 vael**.
- A thrown rock costs about **0.3 vael**.
- Freezing a strip of river costs about **25 vael**.

Show vael only, with the math hidden. Keep joules internally.

## What carries over

Most of what's built is reusable. The physics-priced energy is the game's real identity: it makes magic feel weighty and fair, and it works even better as a **budget for solving a problem** than as damage currency. Keep:

- the engine, arena, runes, wards, movement and turns
- scrying and intent
- passives
- drawing life
- factions, art and tech

What changes is the *purpose*: from "hit harder" to "set up the world".

**Fold in these open problems:**
- Air push is too dominant.
- Sudden death never ends.
- The AI repeats its best move.
- The player can't use the river offensively.

## First prototype: "The burning village"

A small, playable scenario that proves the new loop is fun. It should include:

- fire spreading through grass and wood
- steam and smoke that block sight
- ice crossings over the river
- wards written as rules, with loopholes
- free rune combinations, with new targets (air, fire) and modifiers (wide, narrow)
- a goal other than knockout, such as getting villagers across the bridge or making the Wildcaster flee

### Built (prototype v1)

Playable at the start of the game. What's in:

- **Fire** spreads through dry grass and wood at the end of each round (hidden roll, leaning with the wind). Burning grass turns to ash. A gust carries flames ahead of it.
- **Smoke, steam and fog** block sight: you can't target anything inside or behind a cloud. Smoke rises downwind of burning wood. Boiling water raises steam. `cool air` makes fog. Clouds drift with the wind and thin away.
- **The river** is split into strips. `cool water` on one strip freezes it into an ice crossing (about 25 vael). Thawing it drops whoever stands on it into the water. `lift water` raises a strip into a hanging wall of water that stops anything nearby from catching fire. Dropping it soaks, douses and lands on whoever is underneath.
- **Wards as rules.** Each ward is shown as a sentence ("Nothing thrown at me may touch me."). The loophole: nothing is *thrown* when something held overhead is simply let go. Falling things pass every ward.
- **New runes:** targets `air`, `fire`, `grass`; modifiers `wide`, `narrow`.
- **Goal:** get 2 of 3 villagers across the river by the end of round 8. They walk on their own and wait rather than walk into fire. The Wildcaster raider burns the bridge and lights grass ahead of them. He flees once he drops below 60% energy.
- **Energy in vael** everywhere in the UI (player 80 vael, raider 50).
- **Open problems folded in:**
  - Air push is weaker here (shoves at half strength).
  - The round limit ends the fight.
  - The AI is penalised for repeating its last spell.
  - The river is now a tool: ice, walls of water, dropping water.
- **Heating worn metal and weapons is removed** entirely (Steve's call).

Verified by scripted runs (`tests/game/burningVillage.test.ts`). Doing nothing loses. Each of these wins:

- hold river water over the bridge (0.3 vael);
- put a bank of fog between the raider and the bridge (11 to 22 vael);
- freeze an ice crossing once the bridge is burning (25 vael).
