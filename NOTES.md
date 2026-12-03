# Notes for later

## Progress log

Keep this current with every commit so the next session can pick up cold.

**Done**
- Milestones 1–6 and the fix pass (damage duel, ~300 tests).
- CLAUDE.md rewritten to match DIRECTION.md; milestones re-planned (7–13 are the new direction).
- Milestone 7a: energy rescaled to vael (player 80 vael, rock 0.3, river strip 25) and shown only in vael (`vael()` in `src/engine/log.ts`; `tests/engine/vael.test.ts` holds the anchors).
- Milestone 7b: wards are rules. Hits carry tags (thrown, falling, dropped, strike, heat, cold, body, air; solid or liquid); each ward in `src/data/wards.ts` is a sentence with `stops` and `except`. Seven wards: thrown, solid, heat, cold, elemental, body, wind. Lifts can be aimed (the load hangs over the aim, carrying costs extra) and releasing or collapsing drops it as a `dropped` hit; dropped water drenches and douses. The log quotes the rule that held or the rule the hit got past; the timeline lists every mage's rules. `tests/engine/rules.test.ts` covers every hole.

- Milestone 8a: the reacting world, engine side (`src/engine/world.ts`). New runes `grass`, `air`, `fire`, `wide`, `narrow`. Aim points (`params.aimPoint`). Wind, clouds (fog, steam, smoke) that drift, thin and block sight (nobody aims or scries through them; enemies can't target what they can't see). Fire spreads at the end of each round with hidden rolls, downwind, never across water or a water wall; houses and grass burn; fires smoke. River strips (`river-k`, bands across the river) freeze into crossings, thaw under whoever stands there, lift into water walls that stop thrown things and fire. Hot plates. "push fire" steers flames; "push water" douses; "heat water narrow" boils a kettle's worth into steam. Every spec 4.5 combination is a test in `tests/engine/reacting.test.ts`. The preview now lists `touches`, `ignites`, `douses`, `clouds` and `wind`.

- Milestone 8b: the reacting world, drawn (`src/render/worldView.ts`): dry grass patches, houses as pickable targets, river strips (a faint ring to pick, an ice slab when frozen, a translucent wall when lifted), clouds as puff clusters that ease toward the engine's position, hot plates glowing, a wind vane at the north-west corner. Ground clicks set an aim point (amber ring) while an aimable spell is built; the hint names what the spell will set alight, douse or cloud.

- Milestone 9: the burning village. `src/data/scenarios.ts` holds the scenario (goal, round limit, villagers, brief); `src/engine/goals.ts` moves villagers at the end of each round along the bridge (or a frozen strip when the bridge is gone), stops them at fires, hot plates and any enemy mage within `villagers.fear` who can see them, hurts them on a burning bridge, and reads the goal. The fight ends when the goal is met or failed or the clock runs out; no sudden death (a goalless fight after the last round is harm lead or a draw). Enemies score putting out fires on their own bank above any attack short of a knockout, never set fire to their own bank, stand in the villagers' way, pay a repeat penalty so they vary, and flee the field (the `flee` action) when nearly spent. Goal panel top right (hover for the brief); villagers drawn as small figures. `tests/engine/goals.test.ts`.

- Adventures: the game opens on a picker (`src/ui/adventureSelect.ts`); each card is a scenario from `src/data/scenarios.ts` (the burning village, drive off the Wildcaster, the duel at the bridge). The choice lives in the query string (`?adventure=id`), and the result overlay has an "adventures" button back to the picker.

- Milestone 10a: holding the river. "stop water" on a flowing strip holds it still (`heldBy`, no current: a dunked mage wades out) as a sustained spell that drains every turn; the vague spell holds every strip in range, and the preview lists `holds`. Letting go (release, or the holder collapsing) is a surge downstream (`surge` in `src/engine/world.ts`): ice downstream shatters, whoever stands on it or in the water is swept and loses `riverSurgeDamage`, villagers on the ice are hurt, upstream is untouched. Held strips draw as a glassy sheet. `tests/engine/river.test.ts`.

- Milestone 10b: inventing spells. Saving a spell asks for a name (blank keeps its words); the first spell the player names becomes their signature (starred, first in the bar, number key 1), and the log says `casts "Fling" (push stone)`. Recent casts sit under the saved sigils for reuse or naming (`SigilStore.noteCast/recent`). The ring grows: it widens to `ringMaxRadius` as runes unlock, then the discs shrink (`RuneSlot.scale`). A vague spell shows a line above the circle naming everything it touches ("touches the puddle, the rain barrel and 7 river strips", `src/ui/describe.ts`).

- Milestone 11a: drawing life, engine side (`src/engine/life.ts`). Live pines are engine objects (`pine-k`, kind `tree`, green wood that never burns, block walking) and grass patches carry a little life. `CastParams.drawFrom` pays a spell from a living thing within `life.drawRange` (the body pays any rest); a hidden roll kills the source with chance `deathBase + deathScale × share²`, and a dead source withers. `lifeDebt` and `livesTaken` on the encounter (carried in through `EncounterSetup.lifeDebt`). Enemies who can see a draw say their profile's confusion lines in turn. Quick Recovery counts only what the body paid. `tests/engine/life.test.ts`.

- Milestone 11b: drawing life, on screen. "pay from" chips in the energy box list every living thing in reach (your body first); the chosen source glows green in the scene, the hint says whether it should live, may wither or will likely wither, and the energy bar shows no body cost while a source pays. Withered pines go grey (instance tint) and withered grass turns to straw-grey. The first draw dims the screen with a slow heartbeat (`src/ui/lifeVeil.ts`); later draws that kill replay a short version. The campaign ledger (`src/game/lifeLedger.ts`, `magic-engine.life.v1`) keeps debt, lives taken, whether the secret is learned and whether the first draw was felt; the session carries the debt into every encounter.
- Milestone 12a: the campaign layer. `src/data/campaign.ts` holds chapters, each a run of adventures with the runes it introduces (chapter 1: the lesson teaches the core runes, the village adds grass, air, fire, wide, narrow; chapters 2 and 3 hold the drive-off and the duel). `src/game/campaign.ts` saves wins (`magic-engine.campaign.v1`); an adventure opens when the one before it is won. The picker groups cards by chapter with ticks, locks ("win X first") and the new runes, and a "start the campaign over" button (wins and the life ledger). The player's ring holds only the runes unlocked so far (the session takes a `registry`); enemies always use the whole language. The village opens with a story page handing over its runes. `tests/game/campaign.test.ts`.
- Milestone 12g: counter casters (spec 8.2 item 7). The `counter` action holds a stake (`Caster.counter.pool`) until the holder's next turn begins. The first spell aimed at the holder (`aimAt`, a direct target, or something it wears) that the holder can see meets it in `counterSpell` in `src/engine/spells.ts`: if the stake covers the spell's physics, the holder pays that and the spell unravels (the caster has already paid, nothing lands); otherwise the counter breaks for its whole stake and the spell goes on. Strikes are not spells, and spells aimed elsewhere pass by. The preview carries `counter`; the hint says "may unravel this" until the wards layer is scried, then whether it will. The timeline shows "holding a counter" and the intent words for counter and duel; the scry panel shows the stake with the wards layer. AI: a profile with the `counter` template values holding one by `counter.aiValue` × its foes' energy share, with a heavy repeat penalty so it alternates. Chapter 5, "The Hollowed": the Binder's spirit wears him (profile `hollowed`, solid and wind rules, never flees). `tests/engine/counter.test.ts`.
- Milestone 12f: ward specialists (spec 8.2 item 6). Two new hit tags: `ground` (fire beside or underfoot, now a real hit resolved through wards; `heat` and `elemental` except it, so ordinary heat wards still do not help) and `near` (a spell on an object near a mage). Two specialist rules in `src/data/wards.ts`: the hearth ward ("No heat touches me, nor the ground beneath me") and the keeping ward ("No spell takes hold of what stands near me", `reach` 3 m), checked per target in `guardNear` in `src/engine/spells.ts` against that object's share of the spell; the caster pays anyway, a spent ward breaks and the thing answers. The preview lists `kept` and the hint says so. Chapter 4, "The Binder's rules": a Binder (profile `binder`, Mind 5, shielded, never flees, true name Ismer Vale) with both rules and a binding chain. Endings no longer name the Wildcaster. Specialist rules are enemy-only for now (`WARD_TYPES` is the player's list). `tests/engine/specialists.test.ts`.
- Milestone 12e: true names (spec 6.3). Every enemy has a `trueName` (the Wildcaster is Corvan Ashe, the hedge mage Pell Tamsin). It is the fifth scry layer (`scry.layers` 5, the most expensive) or what a duel won by `duel.nameMargin` strength gives up; known for the whole fight (`knowsName`). A hit spoken by the knower with an `air`, `body`, `heat` or `cold` tag skips any ward that would have answered it (`named` event, the log says "spoken by name, the wards do not answer", the preview lists `named`, the hint says so); thrown, falling and dropped things and the blade are not spoken, so wards still answer those. The scry panel shows the name line; the timeline shows a learned name under the mage. `tests/engine/names.test.ts`.
- Milestone 12d: enemy escalation as caster data (spec 8.2). `mindShield` raises base Guard by a share (scrying shows less, duels cost more; the scry panel says "shielded"); a gem carrier's prefight wards are paid from its gem (`prefightWards` passes `gemId`; scrying energy shows the gem); `feints` gives each committed intent a decoy (`planFeint`: the best other move), `shownIntent` in `src/engine/scry.ts` decides what the timeline shows (decoy after a scry, the truth after a won duel), and the mage always carries out the real move. Chapter 2's Wildcaster is shielded with a gem; chapter 3's mages feint; each adventure's story page says so. `tests/engine/escalation.test.ts`.
- Milestone 12c: mind duels and breaking (`src/engine/duel.ts`). The `duel` action meets a mind within `duel.reach` (2.5 m, needs sight): the player stakes energy, the enemy stakes a hidden, seeded share of its spare (`duelShare` per profile, ±`wobble`), strength is stake ÷ `joulesPerStrength` + Guard, the higher wins, both pay (no Quick Recovery), the loser's intent is laid bare on the timeline, a tie reveals nothing. With `canBreak` (taught by the duel adventure's story, learned for good by winning it: `LifeLedger.breakLearned`), a win breaks the loser's mind for `breakTurns` of the winner's turns: a `pay from` chip offers their energy (`drawMind`, the same death roll over their whole store; a death is a collapse; every draw from a person adds `debtPerPersonDraw`). The scry panel carries the duel section; broken minds show on the timeline.
- Milestone 12b: the forest remembers. Life debt carried into an encounter withers part of its living things before round 1 (`applyLifeDebt` in `src/engine/life.ts`: one source per `life.witherPerDebt`, capped at `witherMaxShare`, chosen by a hidden roll), so sources grow scarcer. Withered pines draw as grey trees. The picker carries a line about the forest once the debt passes a tier, and the campaign's last win ends on one of three endings by debt tier (`src/data/endings.ts`). Fix: `createEncounter` shared each object's `life` record with the scenario data, so a draw or a withering leaked into the next restart.
- Fix: live pines are kind `living` (dead trees stay `tree`), so `heat wood` and the toppling AI no longer see a living pine as lumber.
- Milestone 11c: the mentor's lesson. Adventure `lesson`: no enemies (a fight with no enemy side is decided by its goal alone), Old Hesper as a figure on the bank, three story pages before round 1 (`src/ui/storyScene.ts`), a `draw` goal (two living things), an epilogue, and finishing it marks the secret learned so the other adventures offer the chips.

**Half done**
- Nothing in flight.

**Next**
- Milestone 12 leftovers: hazard arenas (spec 8.2 item 8), and enemies that start duels (needs a reason for the enemy: today a won duel only reads the player's empty intent).
- Animals as life sources (spec 6 lists them; the arena has none yet).
- Playtest balance: passing twice gets Wren knocked out by two boulders (hit factor now 6). The player must act from turn one.

**Known bugs**
- None recorded.

## Autonomous decisions

Design calls made without asking, with the reason. Each follows DIRECTION.md and its examples.

- **Spec rewrite keeps the old milestones 1–6 as "done" and numbers the new direction 7–13**, so old notes and commits still make sense.
- **Ward rules are tag lists in data** (`stops` plus `except`), so a loophole is literally a line in `src/data/wards.ts`. The old `object` id became `solid` to match the spec's table; `elemental` and `body` stay; `thrown`, `heat`, `cold` and `wind` are added. Every DIRECTION example maps onto a rule.
- **Hedge mages carry the thrown ward**, the plainest rule with the most holes (a falling tree, a dropped rock, water, the blade), so chapter 1 teaches "find the hole". The Wildcaster keeps solid + elemental.
- **Dropped loads hit with m·g·h**, so a small rock dropped from 6 m is a scratch and a boulder is a blow; dropping water never hurts, it drenches (Soaked) and puts out fires beneath. Carrying a lift over an aim costs mass × g × distance × 0.1 (`physics.carryFactor`).
- **The log names the rule**: `"Nothing solid strikes me" holds (0.46 vael)` or `past "Nothing thrown touches me"`, and the engine records a `ward` event for each, so the preview can say what gets through which ward (wired into the hint in Milestone 10).
- **Frozen river strips can be stood on; frozen puddles still cannot.** DIRECTION wants ice crossings; the spec's "can't stop on ice" stays for puddles, where it was a slide hazard.
- **Vael scale numbers.** Max energy 5 MJ + 0.5 MJ per Stores (80 vael at Stores 6). `heatScale` 0.03 so a 90 kg skin of river freezes for about 25 vael and a 4 kg kettle of the barrel boils for about 10; the full-power small rock lands at 0.36 vael. Wards hold 1–30 vael, prefight pools 11 / 9 / 4.5 vael. Regen cut to 1% + 0.2% per Stores (about 1.8 vael a turn) so river (3 vael) and fire (2.5 vael a turn) outpace it. Hit factor 10 (a rock takes 1.2 vael, the boulder 32; at 30 the boulder one-shot through any ward). Quick Recovery triggers at 10% of max (about 8 vael). The pommel gem is now small (0.3 vael, runes 0.15 each) so a full-power heat spell still overpowers it; refilling it is a later feature.
- **River strips are bands, not discs.** Each strip is an engine object every 2 m along the centre line; "on the strip" means within half a spacing along the river and inside the river's width, so a frozen strip spans bank to bank and a thaw only drops mages really standing on it. The disc radius (`riverStripRadius`) is only for lifted walls and picking.
- **Clouds are circles with a kind, a radius and a life in rounds.** Sight is a straight line that misses every cloud. Each round they drift one `windDrift` downwind, lose `cloudThin` of radius, and expire. Fog from "cool air" needs a drop of at least `fogCoolDelta`; `slowly` adds rounds; `wide`/`narrow` scale the radius. Fires add a smoke cloud every round, so a burning village blinds both sides.
- **Fire spread is a hidden roll per fire per neighbour** (`fireSpreadChance`, reach `fireSpreadReach`), scaled by 1 + `fireDownwind` × cos(angle to the wind). "push fire" is deterministic: it ignites the best thing that burns within `fireSteerReach` in the aimed direction. A thrown load of water or a dropped one douses; a soaked mage smothers a fire they stand in.
- **"narrow" heats a part** (`narrowMass` kg, or the material's ignition mass): the part has its own fate (steam, a hot spot, a skin of ice) and the bulk keeps its temperature. Boiling a river strip makes steam and the river refills behind it.
- **Fixed things can't be pushed, but the fire on them can** (`canAffect` lets a kinetic verb bind a burning fixed object so "push fire" works on a house).
- **Hot plates:** stone heated past `hotPlateTemp` (80 °C) is impassable for `hotPlateRounds`; the heat log is written by the world, not the spell, so a passive cooling also announces itself.
- **Villagers are not casters.** They have a position and a state (waiting, crossing, safe, hurt) and move only at the end of the round, 3 m along a route the engine recomputes each time: bridge end, far end, safe point; or the nearest frozen strip when the bridge is gone. Fear is "an enemy mage within 3 m who can see me", so fog, steam and smoke really do let them slip past, and shoving an enemy off the bridge really does open the way. Spells never target villagers in chapter 1.
- **The enemy's goal comes first in its scoring** (spec 7.3): `saveValue` (30 vael) for a fire put out on its own bank beats every attack short of a knockout; setting fire to its own bank costs the same, so it never torches its village to get at you. Standing in the villagers' way is a positional term (`guardWeight`), so both enemies drift to the bridge and the player must move them: shove, fog, or a fire by their houses that pulls them back.
- **Fleeing is an action**, planned like any other: an enemy under `fleeShare` (12%) of max runs for the nearest edge each turn and leaves when it reaches it (`knockedOut: 'fled'`). A side whose last mage fled loses "as the other side flees"; scenario goals of kind `flee` read the same flag.
- **Hit factor lowered to 6** (boulder 19 vael, rock 0.7) and the pommel gem to 0.18 vael so a full-power heat spell still overpowers sword runes and gem. The sword starts at body heat like the other worn metal.
- **Aim points are a ground click while building an aimable spell** (throws, lifts, gusts, anything on the air). Clicking a mage or a burning thing aims there instead; Escape or right-click clears. The river surface counts as ground for aiming (fog over the water, a splash into the river), but not for walking.
- **HUD panels can cover targets** near the bottom of the tile (the power slider sits over the south-east bank at 1400×900). Rotate or zoom for now; a later polish pass should fade panels while targeting.
- **Adventures are scenarios, and the choice is a page load.** The picker sets `?adventure=<id>` and reloads, so every subsystem (physics, scene, HUD) is built once per adventure and there is no teardown code to get wrong. Three adventures ship so the picker means something: the villagers (goal), the rout (`flee` goal on the Wildcaster: wear him under 12% and he runs), and the plain duel (knockout goal, no villagers). Playwright scripts load `/?adventure=burning-village` directly.
- **Holding the river is priced as a turn's worth of flow.** Real kinetic energy of water is tiny next to heat (a strip's flow for a turn is about 0.3 vael), so a held strip pays that times `flowHoldFactor` (4): about 1.2 vael of physics, 3 or so with waste, and a quarter of that every turn. The whole river (7 strips) is about 22 vael up front and 5.5 a turn, which is the spec's danger: "stop water" meaning the splash by your feet holds the river and empties you in a few turns. The surge is deterministic (it always catches) because the player chose to let go; it costs 5 vael, carries 3 m downstream and smashes every frozen strip downstream, so a held river is also a trap for anyone on the ice.
- **A signature spell is the first spell you name.** Spec 4.8 says a combination you discover and name becomes your signature; naming is the act, so the first named save is starred and sits first, and the star can be moved. The name is only a label (`CastParams.name`): the engine still parses the words and logs both, so a signature spell is never mechanically special (that is for true names, spec 6.3).
- **Recent spells are a short list, not a history.** Four, newest first, no repeats, hidden once saved: enough to re-cast or name what just worked without a scrolling log.
- **The vague-spell list lives above the circle, not in it.** The ring centre holds one short line; naming eleven things needs a sentence, so it is a pill over the power slider that only appears for a valid untargeted spell with more than one target.
- **Drawing life is how a spell is paid, not a separate action.** Spec 2 allows one action a turn and spec 6.2 pays spells "with the broken enemy's energy", so a draw is a payment choice on a cast: pick a living thing beside you and it pays first, the body pays the rest. That makes the temptation exactly the spec's: the big spell you cannot afford, paid by the pine. "Larger spells raise the death chance" falls out of the share drawn (`deathBase` 4% + 90% × share²); a death adds `debtPerDeath` on top of the energy taken. Living pines are `tree` objects that no rune targets and no fire takes; a 3 m pine holds about 30 vael, a grass patch 3.
- **The secret is gated by the lesson, softly.** Spec 6.1 says the mentor teaches it first, so the pay-from chips appear in other adventures only once the lesson is finished (the ledger's `learned` flag). The lesson itself is a trial in the spec's sense (8.3): a scenario with a `draw` goal and no enemy side. Nothing stops a player skipping it; they just never see the chips.
- **The life debt is never shown as a number.** Spec 6 calls it hidden; the ledger stores it and later milestones read it (withered forests, scarcer sources, the ending). The only thing the player sees is the withering and Hesper's "keep count, the forest does".
- **Worn metal is a true nuisance now:** heating the torc costs 0.02 vael and takes 0.2; a turn's regen covers it. Tests check harm dealt, not energy left.

Ideas and loose ends kept out of the current milestone.

## From Milestone 1

- **Heat scale:** heat and cool pay `TUNING.physics.heatScale` (0.1) of the real thermal energy, so metal is cheap to heat and water or bodies stay costly. Tune it in playtests.
- **Worn metal (Milestone 5):** add the `metal` rune, metal materials (iron, silver, gold), worn items on casters, and a one-time elemental hit on the wearer when an item is heated or cooled. Needs a tuning factor for how much of the item's heat reaches the wearer.
- **There's no rune for targeting a person yet.** Tests add a `foe` target rune as data to check the body and elemental wards. The campaign needs a real one.
- **Lift and stop cast on a caster** pass the body ward check but have no effect yet beyond the log. Real effects come in Milestone 5.
- **Rebound timing:** it counts the caster's own turns. Triggered at the start of a turn it gives two boosted turns; triggered mid-turn it gives one. Revisit if this feels uneven.
- **Ward strength rolls:** the spec lists hidden ward strength checks. Wards are fully deterministic for now; add a roll only if fights feel too predictable.
- **Wood burning:** wood has no ignition point yet. Fire comes with Milestone 5.
- **Thrown objects** hit only when aimed at a caster. With no aim they just fly. Rapier takes over real motion in Milestone 2.

## From Milestone 2

- **Physics is only visual for now.** Rapier moves rocks and logs in the scene but never changes engine state. Syncing them (a pushed rock really moving, and its new spot counting for range) comes with Milestone 5.
- **The river is not an engine object.** Should "heat water" with no chosen target include the whole river? Decide in Milestone 5. Probably the river should be split into segments with real mass.
- **Prop sizes come from the art, not from the mass.** A 400 kg stone boulder would really be about 0.33 m across; it is drawn 0.7 m so it reads on screen. Physics uses the engine mass with the drawn size.
- **Logs** (`kind: 'log'`) are engine objects, but no rune targets them yet. A `wood` or `log` rune would be a data change.
- **Bundle size** is about 4.9 MB (1.8 MB gzipped), mostly Rapier's embedded WASM. If load time matters, load Rapier with a dynamic import, or use the non-compat build with a separate .wasm file.
- **Portrait phones** show the whole tile but small. Consider a closer default zoom on tall screens.
- **Caster mesh colours:** the first enemy gets the rust robe and later enemies get the ochre "add" robe. Move this to caster data (a role field) once enemies have roles in Milestone 6.

## From Milestone 3

- **Stopgaps until Milestone 4:** power is fixed at 0.5, targets use the broadest reading, an untargeted push aims at the nearest enemy, and `block` picks its ward type from three chips in the circle.
- **The broadest reading can be costly.** "push stone" with no chosen target throws every stone in range, the 400 kg boulder included, and can collapse the caster. The preview warns about this, but Milestone 4's target picking is what really fixes it.
- **Enemies only wait** until Milestone 6, so the fight is one-sided for now. It is still useful for feeling out costs and passives.
- **Saved sigils live in browser storage** (`magic-engine.sigils.v1`), up to 9. Move them into save games in Milestone 8.
- **Energy display test:** B cycles Bar / Glow / Both. Decide which reads best in playtesting, then remove the toggle.
- **The ring will crowd as runes are added.** Nine runes fit easily. Past about 16 the ring will need paging or a second ring for targets, with recent and saved spells up front, as the spec asks.
- **Untargeted "lift stone" at 0.5 power** lifts every stone in range about 3 m. Its upkeep can collapse a careless caster within two turns. That is good for teaching, but watch it in playtests.

## From Milestone 4

- **Throws land on their target whatever the power.** The engine moves a thrown object straight onto the victim; power only changes the cost and the impact. Real flight (and misses at low speed) can come with Rapier in Milestone 5.
- **Clicking a target adds its rune.** After "push", clicking a rock adds `stone`. With a target rune but no click, the spell still hits everything in range, and the hint says so.
- **One power setting for the whole spell**, matching the engine. Stacked verbs share it. If playtests want separate dials (heat a lot, throw gently), the engine needs a power per verb.
- **Phones:** the tile is small, so targets are hard to tap. Consider pinch-zoom and a larger pick radius on touch screens.
- **Highlight shells** use each mesh's own shape, so small rocks get thin outlines. If they are hard to see, add a ground ring under each candidate.

## From Milestone 5

- **The player can't use the river yet.** Mages never walk, and pushes always go away from the caster. The player stands west of the river and the enemies stand east, so an air push sends them away from the water. Enemy AI (Milestone 6) can push the player in. For the player, think about movement, a "pull" verb, or pushing toward a clicked point.
- **Ice is very strong.** A half-power air push on a mage standing on ice slid them 9.6 m, off the edge. Freezing a puddle under an enemy costs about two-thirds of a bar from across the river. Watch this in playtests.
- **Heating worn metal is very efficient.** 12 kJ to heat the Wildcaster's torc cost them 15 kJ (with `wornHeatShare` 0.25). Elemental wards are the counter, so enemies should learn to set them (Milestone 6).
- **Fire needs most of the heat slider.** Heat now goes up to +300 °C, and wood catches at 260 °C.
- **Physics shows the result; the engine decides it.** A thrown rock flies along the ghost arc and then settles under physics, so where it ends up on screen can differ a little from its engine position.
- **Flames, splashes and drips are simple placeholders.** Proper effects come in Milestone 9.
- **A debug hook, `__magic.place(id, x, y)`,** moves a mage. It exists for screenshots and checks only.

## From Milestone 6

- **Air push is the strongest move, and nothing blocks it.** The spec says no ward stops an air push, and mages can't move, so a push race decides many fights. Options: let the body ward also catch air aimed at you, add a brace or anchor rune, or make each shove cost more. Needs a decision.
- **Regen outpaces chip damage.** With about 6 kJ back each turn, small pokes never finish a fight, so sudden death can last forever if nobody pushes. Consider a round limit, growing costs in sudden death, or less regen.
- **Enemies spam the best-value move.** Right now that's heating your bracelet (about 1.6 kJ for 2 kJ of damage) until you raise an elemental ward. Add some variety (a penalty for repeating a move) if it feels samey.
- **Worn metal cools back to body heat after it hits.** One hit per spell, never a build-up. Otherwise a bracelet could be heated to 2,000 °C over a few turns.
- **The scry preview shows the reach before the roll.** A spend right at a threshold can come up one layer short. That is the hidden roll working as intended, but it could feel unfair. Consider showing "likely" versus "certain".
- **The hedge mage is timid:** cheap pokes and blocks only.
- **AI profiles live in `src/data/enemies.ts`.** Add new enemy types there.

## Fix pass (after playtesting the live build)

Agreed with Steve, in this order:

1. **Movement.** Done.
2. **Ward weight.** Done. Physical wards cut regen by 1.5 × (their strength as a share of max energy), capped at 80%. Elemental wards cut Guard by 2 × their share, capped at 60%. Each player starts with about 21% less regen from the 15 kJ object ward. The HUD shows this under the energy bar.
3. **The sword.** Done. It has two runes (heat 8 kJ, bind 8 kJ) paid by a 40 kJ pommel gem. A full-power heat spell (+300 °C on 1.4 kg of iron) overpowers runes and gem together; anything gentler is held. The strike costs 1.5 kJ, does 5 kJ × 3 = 15 kJ, has 1.8 m reach and is stopped by object wards. Later: refilling the gem between fights, stealing or draining the gem, and enemy swords.
4. **Air push.** It is still the strongest move. Since movement arrived, enemies step back after each push, so pushing alone no longer wins, but decide whether body wards should catch it.
5. **Fights end decisively.** Sudden death still drags on when everyone just pokes.
6. **Clearer hit feedback.** Floating numbers, and a one-line "why".

Movement notes:
- Clicking the ground with no spell being built walks there. Right-click backs out one level (overlap list, then targets, then spell, then scry panel). The circle has ↶ undo and × clear buttons.
- The AI judges spots by what it can do from there, plus edge and river danger and its range preference. River danger uses its own short scale (1 m), so mages don't shun the whole middle of the map.
- Ground picking only counts upward-facing surfaces, and only the bridge deck, not the top of a rail.

## Damage balance (after "I never hurt anyone" playtest)

- Wards used to absorb hits one-for-one, while the body took three times that. Wards were three times too strong. Now damage is scaled before the wards see it.
- Base waste went from 3× to 2× the physics.
- After round 3, harm dealt decides the fight, not energy left. Doing nothing no longer wins.
- Floating numbers show each hit: red for energy, blue for ward, purple for "ward breaks!".
- Trades measured at the start of the fight: a full-power small rock at the Wildcaster costs 19.9 kJ and takes 24 kJ of energy plus his 12 kJ ward. Heating his torc costs 7.9 kJ for 8 kJ plus 7 kJ of ward.
- Watch for: two enemies focusing the player now hit hard (two rocks in round 1 took about 58 kJ off the player's ward and energy). Ward sources pay down to the low line fast. Moving out of range and raising wards are the counters.

## New direction

See **DIRECTION.md**: the full agreed redesign, with examples. It overrides the spec where they conflict.
- **Campaign saves are a list of won adventure ids**, nothing more; locks, the next adventure and the unlocked runes are derived from `src/data/campaign.ts`, so a campaign change never invalidates a save. Losing records nothing. "Start over" clears wins and the life ledger together (debt belongs to a run) but keeps saved sigils (they belong to the player).
- **Runes unlock by adventure, not by trial.** The spec's "intro trials" fold into the adventure that introduces the runes: the lesson's three pages teach the core language, the village's opening page hands over the world runes. The ring shows only unlocked runes; enemies keep the full registry so their intents never depend on what the player has learned.
- **Debt tiers, not a running wither.** The forest pays once, before a fight, by a hidden roll over every living thing on the map (pines and grass alike), so what a player sees is a thinner forest, never a tree dying for no reason mid-fight. One source per 50 vael of debt (about one killed pine) and never more than 60% of the map, so there is always something left to tempt. The ending reads the same count: clean below 50 vael, stained to 200, hollow above.
- **A duel is the turn's action**, not a free reaction like scrying: it is a gamble with a hidden stake, and spending the turn is what makes the stake matter. Guard and stake share the scry step (18 kJ per point) so the two mind mechanics read on one scale: at Guard 40 the player beats a fresh Wildcaster (Guard 22, staking about 15% of his spare) with roughly 6 vael, and a Drained enemy's open mind falls to almost nothing.
- **Breaking is taught in the duel adventure's opening pages** (Hesper, at the bridge) rather than by a separate trial, so the campaign's three adventures each introduce one secret: drawing, the world's runes, the mind.
- **A broken mind is paid like a pine.** The same `drawFrom` carries a caster id; the body never pays while a source does; the hidden death roll runs over the mage's whole store, so a small spell rarely finishes them and draining them dry always does.
- **Escalation is three caster fields, not three enemy classes.** `mindShield`, `gems` and `feints` are set per scenario on the same Wildcaster and hedge mage, so the campaign's later chapters escalate the same two faces the player already knows. A feint is the enemy's own second-best move, so a decoy is always plausible; scrying is not made useless (it still shows wards, energy and stats), only the intent layer lies.
- **A name skips only the wards it speaks to.** The spec says "some of your spells skip their wards": the ones spoken at the body (air, body, heat and cold on the skin or worn metal). A thrown rock or a falling tree is physics, not speech, so the solid and thrown wards still answer it. This keeps names strong without making every other tool pointless, and the log only claims "the wards do not answer" when a ward would have.
- **Fire scorch is now a hit, but the spec's "wards don't help" still holds for every ward the player knows.** The ground tag is the hole the heat and elemental tables already named ("fire underfoot"), so making it explicit costs nothing and gives the hearth ward something real to close.
- **The keeping ward guards objects, not the mage.** It reads exactly as its sentence: spells that take hold of nearby things fail; a rock flung from across the river is already flying when it arrives, so it is not "taken hold of" near him. The hole is distance, which is the lesson of chapter 4: fight him from range with what lies far from him, or with cold.
- **A counter is the turn's action and lasts one round of turns**, like a held breath: it makes the enemy's intent ("hold a counter") a readable tell on the timeline, and the player's answer is DIRECTION's kind of answer, not a bigger number. Bait it with a cheap spell (one spell springs it either way), overpower it (the stake is hidden until scried), go around it (spells not aimed at the holder: fire at its feet, a wall of water, the hedge mage), or walk up and strike (a blade is not a spell).
- **The holder pays only the physics it unpicks**, not the caster's waste: unravelling a pebble is cheap, so baiting costs the bait-thrower more than the holder, and the real cost of a counter is the turn it spends waiting. A counter needs sight of the caster, in keeping with every other targeted act.

