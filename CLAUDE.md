# CLAUDE.md

## Read first

The design spec below is the source of truth for rules, UI, art direction and milestones. If a request conflicts with the spec, ask before deviating.

## How we work

- One milestone per session, from section 12 of the spec below, in order.
- Start every milestone in plan mode: list the files, data structures and tests you intend to create. Wait for approval before writing code.
- Leave the game runnable and all tests passing at the end of every session.
- Keep changes scoped to the current milestone. Note ideas for later in `NOTES.md` instead of building them.

## Architecture rules

- `src/engine/`: all game rules. Pure TypeScript. Never import Three.js, Rapier or DOM APIs here.
- `src/render/`: Three.js scene, camera, models, effects. Reads engine state; never decides rules.
- `src/ui/`: spell circle, bars, timeline, slider.
- `src/data/`: runes, wards, enemies, chapters, tuning numbers. Adding a rune must be a data change.
- `src/world/`: pure arena layout helpers (terrain, coordinates, validation) shared by engine, physics and render.
- `src/physics/`: the Rapier world. Never imported by the engine.
- All randomness goes through one seeded RNG so hidden rolls are reproducible in tests.

## Code standards

- TypeScript strict mode.
- Vitest tests for every engine function, including edge cases (overcasting to collapse, passives triggering, ward breaking mid hit, draws that kill a source).
- Energy values are numbers in joules internally; convert only for display.
- No magic numbers in logic; tuning values live in `src/data/tuning.ts`.

## Commands

- `npm run dev`: start the dev server
- `npm test`: run tests
- `npm run build`: production build

(Set these up in Milestone 1 if they don't exist yet.)

## Starting prompt for each session

"Read CLAUDE.md. Plan Milestone N only: files, data structures and tests. No code yet."

---

# Magic Engine: Design Spec

Working title. A short, turn based fantasy campaign where every spell costs real energy, priced by physics and paid from the caster's body. Inspired by the magic of the Inheritance Cycle, but an original world. Personal project, not for sale.

This file is the source of truth. If anything here conflicts with older notes, this file wins.

---

## 1. Core pillars

1. **Magic costs real energy.** Every spell is priced in joules from physics and paid from the caster.
2. **Clever beats strong.** Wards block direct attacks, so fights are won by finding gaps: the ground, the air, the bridge, the river.
3. **A dangerous secret.** Only the player can draw life from living things. It is powerful and it has a cost.
4. **Readable, tactile UI.** Runes and sigils, glowing bodies, visible energy flow.

---

## 2. Format

| Area | Decision |
| --- | --- |
| Genre | Turn based tactical magic duels inside a short story campaign |
| Encounters | The player mage vs 1 to 2 enemy mages, plus adds (weaker minions) |
| Turns | Initiative order like BG3 or D&D (d20 + Fitness). On its turn each character may walk a short way and act: cast a spell, release a held spell, or strike. The player may keep acting until they end the turn; each further action in the same turn strains more (cost ×1.5, then ×2, then ×3). Enemies act once. |
| Dice | Hidden rolls (not shown to the player) for ward strength checks, drain outcomes, scrying results |
| Rounds | Usually 3 rounds. After round 3, the side that dealt clearly more harm (energy and ward strength taken from the other side) wins. Otherwise sudden death: keep going until someone is knocked out. |
| Win | Knock out: energy drained to collapse, pushed off the tile, or otherwise incapacitated |
| View | Isometric, using an orthographic 3D camera |
| Platform | Browser |

### 2.0 Crisis encounters

- Most encounters are practical problems a village mage would face (wildfire, flood, a collapsed mine), not duels. Fights are a seasoning.
- A crisis gets worse on a schedule of beats (fire breaks out, the wind swings, someone needs help). Each beat is announced a round or two ahead, in the scenario panel and as rings on the map, so the player can plan before it lands.
- Each crisis has several solutions and lasts about six or seven rounds. It is scored in stars: one for the goal, one for saving everyone, one for finishing with enough strength left. Life drawn will count against the score once drawing exists.

### 2.1 Movement

- Before acting, a mage may walk up to 3 m (tuning) from where its turn began. Walking is free. You can reposition within that circle as often as you like until you act.
- Paths are straight. You can't walk off the tile, into the river (cross by the bridge), through houses, boulders, trees or the barrel, or onto another mage. You can't stop on ice.
- Soaked mages reach half as far.
- Enemies walk too: they step away from edges and the river, timid ones keep their distance, bold ones close in, and they keep their committed move when it still works from the new spot.

---

## 3. Energy

### 3.1 One energy bar

Each caster has a single **Energy** bar, shown both as a bar and as a glow on the caster's body (test both, keep what reads best).

| Energy level | State |
| --- | --- |
| Above the low line | Normal |
| Below the low line (Drained) | Mind is open: Guard drops (see 7). Close to collapse; sets up Rebound |
| Zero | Collapse: knockout, or death in lethal encounters |

1 kcal = 4,184 J. Starting numbers are tuning values; keep them in one config file.

### 3.2 Stats and passives

Every caster has three stats. Each stat sets the size of the passive tied to it. Enemies have them too, and scrying can reveal them.

| Stat | Real analog | Passive | Effect |
| --- | --- | --- | --- |
| Stores | Glucose and glycogen in the body | **Quick Recovery** | After a spell costing at least a set share of max energy, instantly regain a portion of that cost. |
| Fitness | Trained heart and muscles | **Rebound** | After being Drained, climbing back above the recovery line grants better efficiency (less waste) for a few turns. Physics cost never changes; only the waste on top of it drops. Has a cooldown. |
| Mind | Focus and discipline | **Composure** | Sets how much Guard the caster keeps while Drained. |

Stores also sets max energy and base regen. All thresholds, portions, durations and cooldowns are tuning values.

Passives are meant to be gamed: big single spells beat many small ones (Quick Recovery), and dipping low on purpose before recovering sets up a Rebound, at the risk of collapse while Drained.

### 3.3 Spell costs

Costs come from physics, then multiply by inefficiency.

- Lift: mass × 9.8 × height
- Push or throw: ½ × mass × velocity²
- Heat or cool: mass × specific heat × temperature change. Phase changes (melt, freeze, boil) add latent heat. Then multiply by a separate heat scale (tuning value), because real heat costs dwarf motion costs.
- Push air: priced as a volume of air moved at a speed
- Distance: cost multiplier grows with range (curve configurable)
- Efficiency: the caster pays more than the physics; skill and progression lower the waste
- Power slider: one slider sets speed or force for the spell; cost updates live
- Body curve: the result is squeezed onto the body, cost = anchor × (raw / anchor)^exponent, so physics still sets the order but a useful spell costs a felt share of the caster (roughly 5–35%). Harm from hits goes through the same curve, so a spell and its hit weigh alike.
- Fatigue: a tired caster is sloppy; cost rises with the share of energy already spent.

### 3.4 Per turn budget and recovery

- No per-turn energy cap: strain limits spending within a turn (see Turns).
- Small regen each turn (a few percent of the body), plus sources on the map. Energy is a budget for the whole encounter.
- The body curve, fatigue, strain and regen scale are per-scenario rules, so older encounters keep plain physics pricing.

### 3.5 Overcasting and sustained spells

- A spell may cost more than the caster can safely spend. Casting into the Drained zone is allowed; reaching zero means collapse.
- Sustained spells (holding a boulder up, keeping a ward active against pressure) drain every turn until the caster releases or cancels them.
- Example: Energy 40, holding a boulder costs 15 a turn. Two turns later the caster is Drained and close to collapse. Drop it, cancel it, or keep paying. If energy reaches 0, the caster collapses (or dies) holding it.

---

## 4. Spells

### 4.1 Runes

Spells are built from runes. Each rune is a runic glyph with its English word under it. No invented language is required (optional flavor words exist, see appendix).

Starting runes:

| Rune | Type | Effect |
| --- | --- | --- |
| lift | verb | Raise a target against gravity |
| push | verb | Apply force to a target, or to the air itself |
| heat | verb | Add heat |
| cool | verb | Remove heat |
| stop | verb | Cancel motion |
| block | verb | Create a ward |
| stone | target | Rocks and boulders |
| water | target | River, puddles, barrels |
| wood | target | Logs, dead trees and the bridge (living trees are life sources, see 6) |
| grass | target | Dry grass on the meadows |
| air | target | The air at a chosen spot (push makes a gust, cool makes fog, heat lifts clouds away) |
| fire | target | Flames on whatever is burning (cannot be lifted) |
| slowly | modifier | Lower draw rate, spread cost over time |
| wide | modifier | Larger area, more matching things, higher cost |
| narrow | modifier | One nearest thing, smaller area, less waste |

Many more runes will be added. The rune system must be data driven (one definition per rune) so adding one is a data change, not a code change.

### 4.2 Grammar

`[verb] [verb...] [target] [modifier...]`

- Verbs come first, then the target, then modifiers.
- Stacked verbs fire left to right on the same target: "heat push stone" heats the stone, then throws it.
- Modifiers apply to the whole spell.

### 4.3 Vague spells

- Vague spells take the broadest reading ("heat water" heats all nearby water). There are no misfires: a spell always does what it says.

### 4.4 No heating of worn metal

- Heating weapons and worn metal is out of the game. There is no `metal` rune and nobody wears targetable jewelry.

### 4.5 The sword

- The player carries a sword. It cannot be targeted by spells.
- **Strike:** a physical action at close range (1.8 m). It costs a little body energy, hits like a thrown rock, and object wards stop it. It is the player's reason to cross the bridge.

### 4.6 Saved and custom spells

- Players can save rune combos as named sigils and reuse them.
- Late in the campaign, players can invent new spells by combining effects freely.

---

## 5. Wards and the prefight phase

Before round 1, every mage spends a ward budget to set defensive wards.

- A ward costs energy to set, then drains only when it stops something.
- **Ward weight:** while a ward stands, it weighs on its caster. Physical wards (object, body) slow energy regen, in proportion to the strength still standing. Elemental wards lower Guard, because holding off heat spreads the mind thin. Worn-down wards weigh less; broken ones weigh nothing. Warding is a trade-off, not a free shield.
- Each ward has a strength pool. A hit drains the pool first, then the ward's source (caster or gem).
- A caster pays for their ward only down to their low line; a ward can never drain its caster into collapse.
- If neither can pay, the ward breaks and the rest of the hit goes through.
- Rocks and heat hit as hard as the body would suffer them (physics × a tuning factor), and wards absorb that same amount, so a ward wears down exactly as fast as its wearer would. Whatever gets through drains energy. A push that gets through shoves them.
- `block` cast in combat raises a lasting ward on the caster's own turn. It is not a reaction.
- Each ward guards one kind of threat.

| Ward | Stops | Does not stop |
| --- | --- | --- |
| Object ward | Rocks, logs, anything thrown at you | Air pushes, heat, the ground moving under you |
| Elemental ward | Heat and cold aimed at your body | Burning the bridge you stand on |
| Body ward | Spells cast directly on you (lift, stop, push) | Spells cast on things near you |

Ways to beat a ward: go around it (environment), wear it down (many cheap hits), overpower it (one huge hit), hit its source (drain or steal the gem).

Players see enemy wards as faint colored shells, but not their remaining strength.

---

## 6. The secret: drawing life

- Only the player character knows how to draw energy from living things. Enemies cannot, and react with confusion when the player keeps going.
- Sources: trees, plants, animals; later in the story, people (enemies and adds).
- Each draw makes a hidden roll for whether the source dies. Larger and more complex spells raise the death chance.
- A hidden **life debt** tracks everything drained across the campaign. High debt withers the forest on later maps, makes sources scarcer, and changes the ending.
- Theme: use it only when necessary.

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
- Only the player can do this. Enemies react with fear and confusion when they see it.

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
- Enemies glow according to their energy. A mage guarding their mind (defensive or support role) has high Guard and dims their glow.

### 7.3 Enemy intent

- At the start of every round, each enemy commits to one move (shown blurred on the turn timeline). On its turn it does exactly that, unless the move has become impossible, in which case it chooses again.
- Enemies choose by the same preview the player sees: damage, knockouts and shoves toward the edge or the river, against what it costs them. They keep a safety margin above their low line and never pick a move that collapses them.
- Chapter 1 enemies do not scry the player.

### 7.4 Mind duels

- At close range, a caster can start a mind duel. Mind duels arrive in chapter 3. Both sides secretly commit energy at once.
- Each side's strength is committed energy plus current Guard. Higher strength wins. Both pay what they committed.
- The loser's **intent is revealed**: their planned move shows unblurred on the turn timeline. A tie reveals nothing.
- Energy committed to a duel does not trigger Quick Recovery.
- Once the player has learned it (see 6.2), winning a duel also breaks the loser's mind for a few turns.
- The tension: committing a lot can Drain you, which opens your mind and lowers your Guard for the next duel or scry.

---

## 8. Campaign

Short story campaign, fewer but smarter enemies, with adds. New mechanics arrive chapter by chapter.

### 8.1 Enemy escalation

1. Basic mages and adds; simple, fully readable wards
2. Mind shields: scrying shows less
3. Mind duels at close range
4. Feints: false intent on the turn timeline (a won mind duel shows the true intent)
5. Gem carriers: enemies bring stored energy
6. Ward specialists: wards that also cover the ground and nearby objects
7. Counter casters: held reactions that cancel spells mid flight
8. Hazard arenas: fog hides wards, wind pushes everything, ground where some runes fail

### 8.2 Player progression

- Runes unlock chapter by chapter, each introduced through a story moment or a short trial.
- Rune selection must stay fast as the list grows: grouped by type, with recent and saved spells up front.
- Stats grow and efficiency improves.

### 8.3 Factions (draft names)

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
- **First arena:** a small overgrown forest village. A river through the middle, a wooden bridge as the main chokepoint, boulders, pines, dead trees for lumber, a few mossy stone houses with clay roofs, a cobblestone path.
- **Palette:** olive greens, pale stone, terracotta roofs, icy blue water, cream background.
- **Spell colors:** amber for verbs, teal for targets, violet for modifiers.
- The arena keeps its changes within an encounter (frozen river stays frozen, burned bridge stays gone).
- Pushing someone off the tile edge is a knockout.

### 9.1 How the arena reacts

- **Fire:** wood catches from a small hot spot (only the ignition mass is heated). It burns for a few rounds, then is gone. A mage next to a fire, or on a burning bridge, loses energy at the start of each turn; wards don't help. Cooling it below its ignition point puts it out.
- **Falling trees:** pushing a dead tree topples it away from the caster (or toward a chosen mage). It costs the work to tip it over, hits anyone in its fall line as an object (object wards apply), and lies there as a log.
- **The river:** a mage shoved into the water makes a hidden roll. Either the current catches them (energy lost, dragged to the far bank, possibly off the tile) or they scramble out the nearer side. Either way they are **Soaked**: more waste on their next turn. The bridge keeps people dry until it burns.
- **Ice:** only small pieces of water freeze (puddles, a barrel), never the whole river. A mage standing on ice slides much farther when shoved.
- **Fixed things:** the bridge can't be lifted or pushed; it can only burn.
- Every change lasts for the whole encounter.

---

## 10. UI

- **Spell circle:** runes arranged on a ring, grouped by type. Picking runes draws glowing lines that form the spell's sigil. Saved sigils sit in a quick bar.
- **Targeting:** after a verb is picked, valid objects in the scene glow and become clickable; everything else dims. A small list appears only when targets overlap.
- **Object first:** with no spell being built, clicking a thing lists what you can do to it (only what would work), and picking one starts the spell with that thing chosen. Hovering a thing shows its state.
- **Cast guide:** a panel names the next click (verb, what, where, cast) and previews what the spell will do for the spot under the mouse.
- **Power slider:** sets speed or force; shows the energy cost live.
- **Cost preview:** the energy a spell will take flickers out of the bar and glow before casting, including any Quick Recovery refund.
- **Trajectory ghost:** push and lift show a faint arc scaled by the power slider.
- **Turn timeline:** initiative order across the top; enemy intent shown as blurred runes until scried.
- **Energy display:** one energy bar and a body glow, with the low and recovery lines marked, plus icons showing which passives are ready or active.
- **Runes in the world:** the sigil burns briefly into the ground under the caster when casting.
- **Controls:** click runes to build, click targets to aim, Space to cast.

---

## 11. Tech stack

- TypeScript, Vite
- Three.js with an orthographic isometric camera
- Rapier (3D physics, WASM)
- Vitest for tests
- Low poly models built from simple geometry in code first; real assets later
- Seeded random number generator for all hidden rolls, so fights are reproducible in tests

### Architecture rules

- `src/engine/` holds all game rules (energy, spells, wards, turns, rolls, AI decisions). Pure TypeScript, no Three.js imports, fully tested.
- `src/render/` holds the scene, camera, models and effects. It reads engine state and never owns rules.
- `src/ui/` holds the spell circle, bars, timeline and slider.
- `src/data/` holds runes, wards, enemies, chapters and tuning numbers as data files.

---

## 12. Milestones

Do one milestone per session. Each must leave the game runnable and tests green.

1. **Engine core.** Energy bar, stats and passives (Quick Recovery, Rebound, Composure), cost formulas, overcasting and sustained spells, spell parser and grammar, seeded dice, initiative and rounds, knockout checks, wards and the prefight phase. Pure TypeScript with full tests. No graphics.
2. **Arena.** Isometric diorama tile with river, bridge, boulders, pines, dead trees, mossy houses, and placeholder mages. Rapier physics on rocks and logs. Camera and lighting per the art direction.
3. **Spell UI.** Spell circle with sigil lines, saved sigil bar, energy bar plus body glow (test both), passive indicators, cost preview, Space to cast.
4. **Targeting and power.** Highlighted targets after a verb, overlap fallback list, power slider, trajectory ghost.
5. **Spells in the world.** Lift, push (objects and air), heat, cool, stop, block, wired to the engine, with fire, freezing water, falling trees and persistent arena changes.
6. **Enemies.** Enemy mage and add AI on separate turns: set wards, cast what they can afford, protect themselves when low. Scrying and mind defense. Turn timeline with intent.
7. **Drawing life.** Drain trees, plants and animals with hidden death rolls; life debt tracking; enemy confusion reactions.
8. **Campaign layer.** Chapters, rune unlocks with intro trials, enemy escalation, saved games, life debt consequences.
9. **Polish.** Spell effects, sigils burning into the ground, sound, round summary.

---

## 13. Open questions

- Passive numbers: thresholds, refund size, Rebound boost and duration, cooldowns.
- Knockout: what counts besides collapse and falling off the tile?
- Do wordless casting or true names exist in this world?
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
| Ala | slowly |
