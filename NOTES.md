# Notes for later

Ideas and loose ends kept out of the current slice. The old prototype's notes are in git history.

## Story and missions

- **Mission 1, The Hollow:** sneak across the farm; soldiers and bandits with vision cones; Abel's concealment veil triggers by accident when cornered, and drains him while held. Teaches "magic happens before you understand it".
- **The road to town (8 km):** later missions between the riverbank and the town.
- **The voice in the gem:** a mind bound inside it. Who it is, and why it woke Abel's magic early, is the campaign's mystery.
- **Reunion scene:** Abel could walk to his family at the win instead of a card over the scene.
- **The first kill:** consider a quiet beat afterwards (sound falls away, the gem dims) so killing never feels routine.

## The riverbank

- **Balance:** strength was raised to 150 kJ after playtests ended near 14%; a run that follows the gem now wins near 45%. The branch route (never turning the ward off) is viable but the costliest. Watch playtests: if it feels too easy, raise `shellUpkeep`.
- **Push direction is always straight away from Abel.** Positioning is the puzzle. A "pull" or aimed push would be a new verb: ask first.
- **Soldiers don't use the river or trees against Abel.** They only advance and swing.
- **Clicks on figures win over the ground under them.** Q/E rotation solves hidden spots; a held key to force "walk here" might help.
- **The camera fits the whole tile.** Figures are small on a laptop; consider a closer default zoom that follows Abel.
- **From the two-run playtest, not fixed yet:**
  - A click menu can open over the thing you clicked.
  - Abel walks through fallen bodies; walks have no collision.
  - Two soldiers who commit to the same spot stack their red rings into one.
  - Story lines that move on by themselves are easy to miss; consider a short log or a longer hold.

## Tech

- **Bundle** is about 650 kB (three.js). Fine for now.
- **Browser playtest** runs in software WebGL. After every step it fails if any two HUD boxes overlap or one runs off the screen, and on every story line if the click hint covers its words. The shortest win also runs on a phone-sized screen.
- **The backdrop** (cloud sea, forest far below, waterfall) costs about a third of each frame in software WebGL, which slows the playtest; on a real GPU it is negligible.
- **Start-up never leaves a blank page.** WebGL is tried with plainer settings if the first fail; if none open, a card gives the browser's reason and a Try again button. If the browser takes the view away mid-game, a card offers a reload and leaves by itself when the view returns. Shaders compile after the first paint, and large high-density screens draw within a pixel budget (`LOOK.render`). The browser playtest checks both cards.
