# Notes for later

Ideas and loose ends kept out of the current milestone.

## From Milestone 1

- **Heat scale:** heat and cool pay `TUNING.physics.heatScale` (0.01) of the real thermal energy. Tune it in playtests.
- **There's no rune for targeting a person yet.** Tests add a `foe` target rune as data to check the body and elemental wards. The campaign needs a real one.
- **Lift and stop cast on a caster** pass the body ward check but have no effect yet beyond the log. Real effects come in Milestone 5.
- **Rebound timing:** it counts the caster's own turns. Triggered at the start of a turn it gives two boosted turns; triggered mid-turn it gives one. Revisit if this feels uneven.
- **Ward strength rolls:** the spec lists hidden ward strength checks. Wards are fully deterministic for now; add a roll only if fights feel too predictable.
- **Wood burning:** wood has no ignition point yet. Fire comes with Milestone 5.
- **Thrown objects** hit only when aimed at a caster. With no aim they just fly. Rapier takes over real motion in Milestone 2.
