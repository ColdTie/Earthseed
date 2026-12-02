# Magic Engine

Working title. A short, turn-based fantasy campaign where every spell costs real energy, priced by physics and paid from the caster's body.

The design spec and working rules live in [CLAUDE.md](CLAUDE.md). Ideas set aside for later are in [NOTES.md](NOTES.md).

## Commands

```bash
npm ci             # install pinned dependencies
npm run dev        # dev server (currently a text log of a sample duel)
npm test           # unit tests
npm run typecheck  # strict TypeScript check
npm run build      # typecheck + production build
```

## Layout

- `src/engine/`: all game rules. Pure TypeScript, no DOM, Three.js or Rapier.
- `src/data/`: runes, materials, wards, sample casters and every tuning number (`tuning.ts`).
- `tests/engine/`: Vitest tests for the engine.
