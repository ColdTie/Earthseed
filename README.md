# Magic Engine

Working title. A short, turn-based fantasy campaign where every spell costs real energy, priced by physics and paid from the caster's body.

The design spec and working rules live in [CLAUDE.md](CLAUDE.md). Ideas set aside for later are in [NOTES.md](NOTES.md).

## Commands

```bash
npm ci             # install pinned dependencies
npm run dev        # play: build spells on the circle, Space to cast, W to wait, B energy display
npm test           # unit tests
npm run typecheck  # strict TypeScript check
npm run build      # typecheck + production build
```

## Layout

- `src/engine/`: all game rules. Pure TypeScript, no DOM, Three.js or Rapier.
- `src/world/`: arena layout helpers shared by engine, physics and render.
- `src/physics/`: Rapier world for rocks and logs.
- `src/render/`: Three.js scene, camera, lights, low-poly models and the body glow.
- `src/game/`: the player session wrapping the engine.
- `src/ui/`: spell circle, energy bar, passives, saved sigils and the HUD.
- `src/data/`: runes, materials, wards, sample casters and every tuning number (`tuning.ts`).
- `tests/engine/`: Vitest tests for the engine.
