# CLAUDE.md

## Read first

The design spec below is the source of truth for rules, UI, art direction and milestones. It was rewritten to match `DIRECTION.md` (the agreed redesign); where the two still disagree, DIRECTION.md wins. If a request conflicts with the spec, ask before deviating.

## How we work

- One milestone per session, from section 12 of the spec below, in order.
- Start every milestone in plan mode: list the files, data structures and tests you intend to create. Wait for approval before writing code.
- Leave the game runnable and all tests passing at the end of every session.
- Keep changes scoped to the current milestone. Note ideas for later in `NOTES.md` instead of building them.
- Keep the **Progress log** at the top of `NOTES.md` current: done, half done, next, known bugs.

## Architecture rules

- `src/engine/`: all game rules. Pure TypeScript. Never import Three.js, Rapier or DOM APIs here.
- `src/render/`: Three.js scene, camera, models, effects. Reads engine state; never decides rules.
- `src/ui/`: spell circle, bars, timeline, slider, goal panel.
- `src/data/`: runes, wards, materials, enemies, scenarios, tuning numbers. Adding a rune or a ward rule must be a data change.
- `src/world/`: pure arena layout helpers (terrain, coordinates, validation) shared by engine, physics and render.
- `src/physics/`: the Rapier world. Never imported by the engine.
- All randomness goes through one seeded RNG so hidden rolls are reproducible in tests.

## Code standards

- TypeScript strict mode.
- Vitest tests for every engine function, including edge cases (overcasting to collapse, passives triggering, ward breaking mid hit, draws that kill a source, fire jumping a wet gap, a thaw under a mage).
- Energy values are numbers in joules internally; convert to vael only for display (`vael()` in `src/engine/log.ts`).
- No magic numbers in logic; tuning values live in `src/data/tuning.ts`.

## Commands

- `npm run dev`: start the dev server
- `npm test`: run tests
- `npm run build`: production build

## Starting prompt for each session

"Read CLAUDE.md and the Progress log in NOTES.md. Plan Milestone N only: files, data structures and tests. No code yet."

---

# Magic Engine: Design Spec

Working title. A short, turn based fantasy campaign where every spell costs real energy, priced by physics and paid from the caster's body. Inspired by the magic of the Inheritance Cycle, but an original world. Personal project, not for sale.

This file is the source of truth. If anything here conflicts with older notes, this file wins.

---

## 1. Core pillars

1. **The world reacts** (Breath of the Wild). Fire spreads, water freezes and boils, smoke hides, wind carries. Things affect each other, not just you. Combos are discovered, not calculated.
2. **Runes are a language you write in** (Scribblenauts). Any verb works on any target. Physics prices whatever you describe, so anything you can say, you can try, if you can pay.
3. **Opponents are minds behind rule-shaped wards** (Inheritance). A ward is a sentence. Fights are won by finding the hole in the sentence, reading intent, or reading a mind.
4. **Magic costs real energy.** Every spell is priced in joules from physics and paid from the caster. Shown as **vael**; the math stays hidden.
5. **A dangerous secret.** Only the player can draw life from living things. It is powerful and it has a cost.
6. **Damage is not the score.** Each encounter has a situation and a goal: hold the bridge, get the villagers across, make the Wildcaster flee, win the duel.

Touchstones, in priority order: Inheritance Cycle, Breath of the Wild, Scribblenauts.

---

## 2. Format

| Area | Decision |
| --- | --- |
| Genre | Turn based tactical magic encounters inside a short story campaign |
| Encounters | The player mage vs 1 to 2 enemy mages, plus adds (weaker minions), in a situation with a goal |
| Turns | Initiative order (d20 + Fitness). On its turn each character may walk a short way, then takes exactly one action: cast one spell, release a held spell, strike, or pass. |
| Dice | Hidden rolls (not shown to the player) for drain outcomes, scrying results, fire spread, the river's current |
| Rounds | Each scenario sets a round limit. The encounter ends when the goal is met or failed, or when one side has nobody standing. No sudden death. |
| View | Isometric, using an orthographic 3D camera |
| Platform | Browser |

### 2.1 Movement

- Before acting, a mage may walk up to 3 m (tuning) from where its turn began. Walking is free. You can reposition within that circle as often as you like until you act.
- Paths are straight. You can't walk off the tile, into the river (cross by the bridge or over ice), through houses, boulders, trees or the barrel, or onto another mage. You can't stop on a frozen puddle; you can stand on frozen river ice (it is a crossing, and a risk).
- Soaked mages reach half as far.
- Enemies walk too: they step away from edges and the river, timid ones keep their distance, bold ones close in, and they keep their committed move when it still works from the new spot.

---

## 3. Energy

### 3.1 Vael

A real person holds about 8 MJ of stored energy. Bigger, real-world numbers let magic be grander: moving water, heating air, toppling trees.

- 1 vael = 0.1 MJ (100 kJ). Joules internally, vael on screen, never both.
- The player holds about **80 vael**. A thrown rock costs about **0.3 vael**. Freezing a strip of river costs about **25 vael**. Boiling part of a rain barrel for steam costs about **10 vael**.
- These anchors are tests. Tuning may move, the anchors stay.

### 3.2 One energy bar

Each caster has a single **Energy** bar, shown both as a bar and as a glow on the caster's body.

| Energy level | State |
| --- | --- |
| Above the low line | Normal |
| Below the low line (Drained) | Mind is open: Guard drops (see 7). Close to collapse; sets up Rebound |
| Zero | Collapse: knockout, or death in lethal encounters |

### 3.3 Stats and passives

Every caster has three stats. Each stat sets the size of the passive tied to it. Enemies have them too, and scrying can reveal them.

| Stat | Real analog | Passive | Effect |
| --- | --- | --- | --- |
| Stores | Glucose and glycogen in the body | **Quick Recovery** | After a spell costing at least a set share of max energy, instantly regain a portion of that cost. |
| Fitness | Trained heart and muscles | **Rebound** | After being Drained, climbing back above the recovery line grants better efficiency (less waste) for a few turns. Physics cost never changes; only the waste on top of it drops. Has a cooldown. |
| Mind | Focus and discipline | **Composure** | Sets how much Guard the caster keeps while Drained. |

Stores also sets max energy and base regen. All thresholds, portions, durations and cooldowns are tuning values. Passives are meant to be gamed: big single spells beat many small ones (Quick Recovery), and dipping low on purpose before recovering sets up a Rebound, at the risk of collapse while Drained.

### 3.4 Spell costs

Costs come from physics, then multiply by inefficiency.

- Lift: mass × 9.8 × height. Lifting something over a target adds the work of carrying it there.
- Push or throw: ½ × mass × velocity²
- Heat or cool: mass × specific heat × temperature change. Phase changes (melt, freeze, boil) add latent heat. Then multiply by a heat scale (tuning value), because real heat costs dwarf motion costs.
- Air: priced as a volume of air moved, heated or cooled.
- Stop: the kinetic energy of what is moving. Flowing water is held, not stopped: it keeps draining until released.
- Distance: cost multiplier grows with range (curve configurable).
- Efficiency: the caster pays more than the physics; skill and progression lower the waste.
- Power slider: one slider sets speed, height, force or temperature for the spell; cost updates live.

### 3.5 Per turn budget and recovery

- No per-turn energy cap: one action per turn already limits spending. A config slot is kept in case playtesting needs one.
- Small regen each turn, plus sources on the map.

### 3.6 Overcasting and sustained spells

- A spell may cost more than the caster can safely spend. Casting into the Drained zone is allowed; reaching zero means collapse.
- Sustained spells (holding water in the air, holding back a river) drain every turn until the caster releases or cancels them.
- **A spell does exactly what it says, and that is the danger.** "stop water" meaning the splash near you stops the whole river. The preview warns you (the cost, the collapse, what it will touch), but it will not save you from your own wording.

---

## 4. Spells

### 4.1 Runes

Spells are built from runes. Each rune is a runic glyph with its English word under it. No invented language is required (optional flavor words exist, see appendix). The rune system is data driven: one definition per rune, so adding one is a data change.

Current runes:

| Rune | Type | Effect |
| --- | --- | --- |
| lift | verb | Raise a target against gravity; aimed, it carries the target over the aim |
| push | verb | Apply force to a target, or to the air |
| heat | verb | Add heat |
| cool | verb | Remove heat |
| stop | verb | Cancel motion; hold flowing water |
| block | verb | Raise a ward (a rule) on yourself |
| stone | target | Rocks and boulders |
| water | target | The river (in strips), puddles, barrels |
| wood | target | Logs, dead trees, the bridge, houses (living trees are life sources, see 6) |
| metal | target | Worn items and metal objects |
| grass | target | Dry grass patches |
| air | target | The air at a point: a gust, a fog bank, a warm draught |
| fire | target | Anything burning |
| slowly | modifier | Spread the cost over several turns (with a surcharge) |
| wide | modifier | Reach everything matching near the chosen target; a bigger volume of air |
| narrow | modifier | Work on a small part of the target: a hot spot, a skin of ice, a kettle's worth of steam |

### 4.2 Grammar

`[verb] [verb...] [target] [modifier...]`

- Verbs come first, then the target, then modifiers.
- Stacked verbs fire left to right on the same target: "heat push stone" heats the stone, then throws it.
- Modifiers apply to the whole spell.

### 4.3 Vague spells

- Vague spells take the broadest reading ("heat water" heats all water in range, the river included). There are no misfires: a spell always does what it says. The preview shows everything it will touch.

### 4.4 Aiming

- Throws, air and lifts can be **aimed**: at a mage, at an object, or at a point on the ground. Aim decides where a thrown thing lands, where a gust blows, where fog forms, where lifted water hangs.

### 4.5 Combinations that must work

These are the acceptance tests for the rune language. Each is castable and does what it says:

- **"cool air slowly"** makes a lingering fog bank at the aim.
- **"lift water"** raises a wall of water: fire does not spread past it, thrown things do not pass it, and letting go drops it on whoever stands beneath.
- **"push fire"** steers flames: the fire jumps to the next thing that can burn in the aimed direction.
- **"heat stone slowly"** makes a hot plate nobody will step on.
- **"heat water narrow"** on the rain barrel boils a kettle's worth: a steam cloud drifts with the wind.
- **"push air"** at a fire sets the wind and fans the fire that way; at smoke, it clears it; at a mage, it shoves them.
- **"cool water"** on a river strip freezes a crossing. **"heat water"** on that ice thaws it under whoever stands there.
- **"heat grass"** sets a patch alight; the fire creeps on its own toward the next grass, the woodpile, the house.

### 4.6 Heating worn metal

- Metal needs little energy per degree, and jewelry is light, so heating what an enemy wears is cheap. Heating or cooling a worn item counts as heat or cold aimed at the wearer's body: a heat or cold ward takes it first. Whatever gets through drains the wearer once, when the spell lands. It is a nuisance, not a win.

### 4.7 The runed sword

- The player carries a sword carved with protection runes: small wards of its own against heat and cold, and against being moved. Its pommel gem pays for them, so an enemy trying to heat the sword drains the gem, not the wearer.
- A strong enough spell can overpower runes and gem together; an empty gem leaves the sword open.
- **Strike:** a physical action at close range (1.8 m). It costs a little body energy and lands as a blow. Wards against solid things stop it; a ward against thrown things does not. It is the player's reason to cross the bridge.

### 4.8 Saved and signature spells

- Players can save rune combos as named sigils and reuse them.
- A combination you discover and name becomes your signature spell. Late in the campaign, new verbs and targets widen what can be said.

---

## 5. Wards are rules

Before round 1, every mage spends a ward budget to set wards. A ward is a **rule**: a sentence about what cannot touch its caster. Each rule has a hole, and finding it is the game.

| Ward | Rule | Stops | The hole |
| --- | --- | --- | --- |
| thrown | "Nothing thrown touches me." | Thrown objects | Things that fall or are dropped; a blade; water |
| solid | "Nothing solid strikes me." | Thrown, falling and dropped solids; strikes | Water (it is not solid); heat; wind |
| heat | "No heat touches my skin." | Heat on the body and worn metal | Cold; fire underfoot; steam; smoke |
| cold | "No cold touches my skin." | Cold on the body and worn metal | Heat |
| elemental | "Neither heat nor cold touches my skin." | Both | Fire underfoot; the ground; the air |
| body | "No spell takes hold of my body." | Lift, push, stop cast directly on the mage | The ground moving, the air, things thrown |
| wind | "No wind moves me." | Air pushes | Everything that is not air |

- Players see every mage's ward rules (the shells are visible, and the rule is the shell's shape) but not their remaining strength; strength needs scrying.
- A ward costs energy to set, then drains only when it stops something.
- **Ward weight:** while a ward stands, it weighs on its caster. Physical wards (thrown, solid, body, wind) slow energy regen in proportion to the strength still standing. Elemental wards (heat, cold, elemental) lower Guard. Worn-down wards weigh less; broken ones weigh nothing.
- Each ward has a strength pool. A hit drains the pool first, then the ward's source (caster or gem). A caster pays for their ward only down to their low line. If neither can pay, the ward breaks and the rest of the hit goes through.
- Hits carry **tags** (thrown, falling, dropped, strike, heat, cold, body, air; solid or liquid). A ward's rule is a list of tags it stops and tags it excepts. Adding a ward is a data change.
- Rocks and heat hit as hard as the body would suffer them (physics × a tuning factor), and wards absorb that same amount. A push that gets through shoves.
- `block` cast in combat raises a lasting ward on the caster's own turn. It is not a reaction.
- When a ward holds, the log says which rule held ("Nothing thrown touches me"), so the player learns the sentence they have to get around.

Ways to beat a ward: find the hole (lawyer it), go around it (environment), wear it down, overpower it, hit its source.

---

## 6. The secret: drawing life

- Only the player character knows how to draw energy from living things. Enemies cannot, and react with confusion when the player keeps going.
- Sources: trees, plants, animals; later in the story, people (enemies and adds).
- Each draw makes a hidden roll for whether the source dies. Larger and more complex spells raise the death chance.
- A hidden **life debt** tracks everything drained across the campaign. High debt withers the forest on later maps, makes sources scarcer, and changes the ending.
- Theme: the temptation. You're out of energy and the bridge is burning with villagers on it. The pine beside you is full of life.

### 6.1 How it is introduced

- An old mentor teaches the player the secret in a quiet story scene, starting with the small life around them: grass, insects, a tree.
- The first time the player draws, they feel the life leave the source, as if they were dying themselves. The screen dims, sound falls away and a heartbeat slows, then the energy rushes in.
- Every later draw that kills its source replays a short version of this feeling, so killing never becomes routine.

### 6.2 Breaking a mind

- Unlocked later in the story. Once learned, every mind duel the player wins **breaks** the loser's mind.
- For a few turns (tuning value), the player can pay for any spell with the broken enemy's energy instead of their own. Then the break wears off.
- The player may drain a broken enemy to zero, which knocks them out (or kills them in lethal encounters).
- The player always chooses exactly which source to draw from; draws never spill onto allies.
- Each draw from a person uses the same hidden death roll as other sources and adds heavily to life debt.

### 6.3 Names

- Learn an enemy's true name through scrying or a mind duel, and some of your spells skip their wards entirely. Late-game and rare.

---

## 7. Scrying and mind defense

### 7.1 Guard

- Every caster has a **Guard** value, set by their Mind stat. Guard is their mind defense.
- While Drained, a caster's mind is **open**: Guard drops to a share of its normal value. Composure sets how big that share is.
- An open mind is visible: the caster's glow flickers. Their intent still needs scrying or a mind duel to read.

### 7.2 Scrying

- Scrying spends energy against the target's Guard. Each step of Guard the spend beats reveals one more layer, in order: ward strength, energy, intent, stats and passives. A hidden roll makes the spend waver a little.
- Scrying costs energy but not your turn, at most once per turn.
- What you learn lasts while it stays true: ward strength and stats for the fight, energy for the round, intent until that mage acts.
- An open (Drained) mind has less Guard, so the same spend reveals more.
- Enemies glow according to their energy. A mage guarding their mind has high Guard and dims their glow.

### 7.3 Enemy intent

- At the start of every round, each enemy commits to one move (shown blurred on the turn timeline). On its turn it does exactly that, unless the move has become impossible, in which case it chooses again.
- Enemies choose by the same preview the player sees, scored against **their goal**: stopping the villagers, holding the bridge, saving their houses, staying out of the river, and only then harm. Repeating last turn's move is penalised, so they vary.
- Enemies cannot target what they cannot see: smoke, steam and fog break line of sight.
- Chapter 1 enemies do not scry the player.

### 7.4 Mind duels

- At close range, a caster can start a mind duel. Mind duels arrive in chapter 3. Both sides secretly commit energy at once.
- Each side's strength is committed energy plus current Guard. Higher strength wins. Both pay what they committed.
- The loser's **intent is revealed**: their planned move shows unblurred on the turn timeline. A tie reveals nothing.
- Energy committed to a duel does not trigger Quick Recovery.
- Once the player has learned it (see 6.2), winning a duel also breaks the loser's mind for a few turns.

---

## 8. Campaign

Short story campaign, fewer but smarter enemies, with adds. Every encounter is a situation with a goal; new mechanics arrive chapter by chapter.

### 8.1 Goals

Each scenario names a goal and a round limit. Examples: get the villagers across the bridge; hold the bridge until help comes; make the Wildcaster flee; cross the river; stop the flood; capture without harm. Knockouts still end a fight when one side has nobody standing. There is no score by damage.

### 8.2 Enemy escalation

1. Basic mages and adds; one ward rule each, plainly readable
2. Mind shields: scrying shows less
3. Mind duels at close range
4. Feints: false intent on the turn timeline (a won mind duel shows the true intent)
5. Gem carriers: enemies bring stored energy
6. Ward specialists: longer rules that also cover the ground and nearby objects
7. Counter casters: held reactions that cancel spells mid flight
8. Hazard arenas: fog hides wards, wind pushes everything, ground where some runes fail

### 8.3 Player progression

- Runes unlock chapter by chapter, each introduced through a story moment or a short trial.
- Rune selection must stay fast as the list grows: grouped by type, with recent and saved spells up front.
- Stats grow and efficiency improves.

### 8.4 Factions (draft names)

| Name | Who |
| --- | --- |
| Wardkeepers | Village and forest defenders; support mages who specialize in wards |
| Binders | An order that controls spirits |
| Hollowed | A Binder taken over by a spirit |
| Wildcasters | Self taught hedge mages, often the adds |
| Lifesworn | The player's secret title, tied to drawing life |

---

## 9. Arena and art direction

- **Style:** low poly floating diorama tile with the soil edge showing; soft warm light; muted colors.
- **First arena:** a small overgrown forest village. A river through the middle, a wooden bridge as the main chokepoint, boulders, pines, dead trees for lumber, dry grass, a woodpile, a few mossy stone houses with clay roofs and wooden doors and beams, a cobblestone path.
- **Palette:** olive greens, pale stone, terracotta roofs, icy blue water, cream background.
- **Spell colors:** amber for verbs, teal for targets, violet for modifiers.
- Every change lasts for the whole encounter: frozen river stays frozen until thawed, burned bridge stays gone, ash stays ash.
- Pushing someone off the tile edge is a knockout.

### 9.1 How the arena reacts

- **Fire.** Wood and grass catch from a small hot spot (only the ignition mass is heated). Fire burns for a few rounds, then the thing is gone (ash). At the end of every round, each fire makes a hidden roll to jump to anything that can burn within its reach, more likely downwind, never across water or a wall of water. A mage next to a fire, or on a burning bridge, loses energy at the start of each turn; wards don't help. Cooling a fire below its ignition point puts it out; water thrown or dropped on it puts it out.
- **Wind.** Pushing air sets the wind for a few rounds. Wind carries smoke, steam and fog, and leans fire spread downwind.
- **Clouds.** Boiling water makes steam; fires make smoke; cooling air makes fog. Clouds drift with the wind, thin out over rounds, and block line of sight: nobody can aim a spell at a mage they cannot see, and scrying needs sight too.
- **The river.** It flows. It is made of strips: each strip can be frozen into a crossing, thawed, lifted as a wall, or held still. A mage shoved into open water makes a hidden roll: the current catches them (energy lost, dragged downstream, possibly off the tile) or they scramble out. Either way they are **Soaked** (more waste next turn, and they dry a fire they stand in). The bridge keeps people dry until it burns.
- **Ice.** Frozen puddles make a mage slide far when shoved. Frozen river strips can be walked on; thaw one under a mage and they fall in.
- **Water walls.** Lifted water hangs where it was lifted (or over its aim). Fire does not jump past it, thrown things stop at it, and dropping it soaks and douses whatever is beneath.
- **Falling trees.** Pushing a dead tree topples it away from the caster (or toward a chosen aim). It hits anyone in its fall line as a falling object and lies there as a log.
- **Hot plates.** Heated stone stays hot for rounds. Nobody walks onto hot stone; standing next to it is fine.
- **Fixed things.** The bridge and the houses can't be lifted or pushed; they can only burn.

---

## 10. UI

- **Spell circle:** runes arranged on a ring, grouped by type. Picking runes draws glowing lines that form the spell's sigil. Saved sigils sit in a quick bar.
- **Targeting:** after a verb is picked, valid objects in the scene glow and become clickable; everything else dims. A small list appears only when targets overlap. A ground click sets the aim point when the spell can take one.
- **Power slider:** sets speed, height or temperature; shows the cost in vael live.
- **Cost preview:** the energy a spell will take flickers out of the bar and glow before casting, including any Quick Recovery refund. The preview also says what the spell will touch and what will get through which ward.
- **Trajectory ghost:** push and lift show a faint arc scaled by the power slider.
- **Turn timeline:** initiative order across the top; enemy intent shown as blurred runes until scried; each mage's ward rules listed under their name.
- **Goal panel:** the scenario's goal, its progress, and the rounds left.
- **Energy display:** one energy bar in vael and a body glow, with the low and recovery lines marked, plus icons showing which passives are ready or active.
- **The world:** flames, smoke, steam, fog, ice and ash drawn in the scene; a wind vane when the wind blows.
- **Runes in the world:** the sigil burns briefly into the ground under the caster when casting.
- **Controls:** click runes to build, click targets or the ground to aim, Space to cast.

---

## 11. Tech stack

- TypeScript, Vite
- Three.js with an orthographic isometric camera
- Rapier (3D physics, WASM)
- Vitest for tests
- Low poly models built from simple geometry in code first; real assets later
- Seeded random number generator for all hidden rolls, so fights are reproducible in tests

### Architecture rules

- `src/engine/` holds all game rules (energy, spells, wards, turns, rolls, fire, clouds, goals, AI decisions). Pure TypeScript, no Three.js imports, fully tested.
- `src/render/` holds the scene, camera, models and effects. It reads engine state and never owns rules.
- `src/ui/` holds the spell circle, bars, timeline, slider and goal panel.
- `src/data/` holds runes, wards, materials, enemies, scenarios and tuning numbers as data files.

---

## 12. Milestones

Do one milestone per session. Each must leave the game runnable and tests green.

**Done (the damage-duel foundation):**

1. **Engine core.** Energy, stats and passives, cost formulas, overcasting and sustained spells, parser and grammar, seeded dice, initiative, knockouts, wards.
2. **Arena.** Isometric diorama, river, bridge, props, placeholder mages, Rapier on rocks and logs.
3. **Spell UI.** Spell circle with sigils, saved sigil bar, energy bar and glow, passive indicators, cost preview.
4. **Targeting and power.** Highlighted targets, overlap list, power slider, trajectory ghost.
5. **Spells in the world.** Lift, push, heat, cool, stop, block; fire, frozen puddles, falling trees, the river, worn metal.
6. **Enemies.** Enemy AI with intents, scrying, the timeline, movement, ward weight, the runed sword.

**The new direction:**

7. **Vael and rule wards.** Energy rescaled to about 80 vael and shown only in vael. Wards become data-driven rules with tagged hits and holes (thrown, solid, heat, cold, elemental, body, wind). Falling and dropped hits, lifting over an aim and letting go, the log naming the rule that held, ward rules shown on the timeline. The `wind` ward answers the air push.
8. **A reacting world.** `air`, `fire` and `grass` targets, `wide` and `narrow` modifiers, aim points. Grass, woodpile and houses as flammable objects; fire spread with wind; steam, smoke and fog clouds that block sight; the river in strips with ice crossings, thaws and water walls; push water to douse; hot plates. Every combination in 4.5 castable.
9. **The burning village.** Scenario data with goals and round limits; villagers who cross when the way is clear; enemy AI that scores against its goal, defends its village, cannot see through smoke, and varies its moves; enemies that flee; the goal panel; the prototype playable end to end. No sudden death.
10. **Inventing spells.** Named signature spells, recent spells up front, a growing ring; "stop water" holding the river and the surge when it is released; the preview naming everything a vague spell touches.
11. **Drawing life.** Drain trees, plants and animals with hidden death rolls; life debt tracking; enemy confusion reactions; the mentor scene.
12. **Campaign layer.** Chapters, rune unlocks with intro trials, enemy escalation, mind duels, saved games, life debt consequences, names.
13. **Polish.** Spell effects, sigils burning into the ground, sound, round summary.

---

## 13. Open questions

- Passive numbers at vael scale: thresholds, refund size, Rebound boost and duration, cooldowns.
- Knockout: what counts besides collapse, falling off the tile and fleeing?
- Do wordless casting or true names exist beyond 6.3?
- Project name.

---

## Appendix: optional flavor words

Spoken aloud on cast, never required.

| Word | Meaning |
| --- | --- |
| Vara | lift |
| Vecta | heat |
| Apso | cool |
| Hya | stop |
| Pato | push |
| Altu | block |
| Calcus | stone |
| Laqwa | water |
| Silva | wood |
| Ferra | metal |
| Aer | air |
| Ignis | fire |
| Herba | grass |
| Ala | slowly |
| Lata | wide |
| Acu | narrow |
