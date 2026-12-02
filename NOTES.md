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
