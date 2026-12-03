# Notes for later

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

## Burning village: follow-ups

- Holding river water over the bridge costs only 0.3 vael. It's the cleverest answer, and maybe too cheap. Consider pricing held water by its spray, or letting the raider target the wall.
- The raider never looks up (`looksUp: false`), so dropping things on him always works. Later enemies should watch the sky.
- The old duel (`SAMPLE_ENCOUNTER`) still runs in joules at its old scale. Each scenario sets its own `maxEnergy`.
- The fire start corners are near the tile edge. Consider moving them into view.
- Villagers are tiny on screen. They may need a marker or a name tag.
- `fuel` (modifier): a burning thing in reach pays for the spell from its heat (`TUNING.fuel`), cooling as it pays and going out below its ignition point. Can't combine with `slowly`. Draws nothing from the caster's body, so no Quick Recovery.
- Thrown things can be aimed at any spot (`at`), not just a mage. They reach v²/g and fall short otherwise. Thrown water douses fire where it lands, then flows home.
- Casting is now a guided flow: verb → what → where → cast. The guide panel and the mouse tooltip preview the outcome for the spot under the mouse.
- Fixed from the playtest: the ice route (a frozen strip is now a bank-to-bank band, and villagers on a crossing keep going instead of turning back), villagers spread out at a crossing, they walk around mages, and a villager stopped partway shows "waiting". The lift aim works now that the slider no longer covers the map. Hovering previews where a lifted thing will hang.
- Hover card: with no spell being built, pointing at a mage or object shows its state (temperature, burning, held, wards). Enemy energy stays hidden for scrying.

## Big changes, step 1: energy you feel, act as much as you can bear

- Built from the playtest report's ideas #3 and #4. Rules live in `TUNING.body`. A scenario opts in through `rules` (`bodyCurve`, `fatigue`, `strain`, `regenScale`), and the burning village does.
- Typical costs now run from 2 to 28 of Wren's 80 vael, and regen is about 1.9 a turn.
- Still true: the held-water trick wins cheaply in round 1, so Wren ends with about 70 of 80. The crisis needs more pressure (more fires, longer rescue, the raider fighting smarter) before the budget really bites. That is idea #5.
- Enemies still act once per turn. Letting them chain actions is a later AI task.
- Idea #1 is built as an addition to the spell circle. With no spell being built, clicking a thing lists what you can do to it (`actionsOn`): verbs that work on it, its fire if it burns, a gust at a mage, a ward on yourself, and "drop" for things you hold. Picking one starts the spell with the thing already chosen.
- Lift and drop in one turn was too strong (4.8 vael for a 16 vael hit). A thing lifted this turn can only fall on your next turn (`Sustained.fresh`).
- Next: idea #5, the crisis needs more pressure so the energy budget bites. Ideas: more fire starts, the raider rekindling, a second problem mid-crisis such as a flood or a cart stuck on the bridge, and scoring on energy left.

## Big changes, step 2: crisis encounters

- `src/engine/crisis.ts` adds beats (`ignite`, `wind`, `flee`), the forecast (`upcomingBeats`) and the score (`crisisScore`, in stars). Beats run at the start of their round.
- The burning village is now a crisis. Hanna is at home in the east house; fire reaches her door in round 2, sparks hit the west meadow in round 3, and the wind swings toward the bridge in round 4. The goal is 3 of 4 by round 7.
- Scripted results:
  - doing nothing fails;
  - water over the bridge, or an ice crossing, saves 3 (1 star);
  - fog alone now fails;
  - guarding the bridge, then walking up and cooling the door fire, saves 4 with 74% strength left (3 stars);
  - over-spending saves 4 for 2 stars.
- Hot things now cool each round (`coolDown`, half the gap to the air; water is left alone). Before this, a smothered log stayed "too hot to pass" forever.
- The camera sits the board higher and a little smaller, so the spell circle covers less of it.
- Next ideas:
  - a second crisis, such as a flood or a collapsed mine, to prove the beat system beyond fire;
  - beats that react to the player (the raider relights a fire you put out);
  - a round summary after each round;
  - counting life drawn in the score once drawing exists.
