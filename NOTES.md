# Notes for later

Ideas and loose ends kept out of the current slice. The old prototype's notes are in git history.

## Next session: start here

- **Branch:** all recent work is on `claude/peaceful-brown-5kxu4z` (it continues `claude/nifty-einstein-5cp3n6`), ahead of the default branch `claude/optimistic-volta-sgxeY` and not merged. Start from it.
- **State:** The Riverbank plays start to finish; winning it, "Go on" opens The Night Camp. The night's first two slices play: hide from the lantern or be seen; then the gem holds the mage while Abel puts the young soldier to sleep, lends the gem strength, or lets the hold run out. `npm test` (158 unit tests) and `npm run e2e` (15 browser checks) pass.
- **Published page:** a private artifact, slug `9c25104a-d877-4f4f-82ac-964740584953`. After each change, run `npm run build` and republish `dist/index.html` to that slug.
- **Next:** slice 3 of The Night Camp, the mage fight (below). Plan it with the user first.

## Story and missions

- **Mission 1, The Hollow:** sneak across the farm; soldiers and bandits with vision cones; Abel's concealment veil triggers by accident when cornered, and drains him while held. Teaches "magic happens before you understand it".
- **The road to town (8 km):** after The Night Camp; ideas below.
- **The voice in the gem:** a newborn dragon, killed by soldiers the moment it hatched; its mind lives on in the stone. It says so in its hold on the mage (built). Its name, and how it came into the stone, are still open.
- **Reunion scene:** Abel could walk to his family at the win instead of a card over the scene.
- **The first kill:** consider a quiet beat afterwards (sound falls away, the gem dims) so killing never feels routine.

## The Night Camp (mission 3)

The user's outline: the family sleeps in the forest; the gem wakes Abel because it senses a magic user nearby, tells him where he is coming from and has him hide behind a tree and wait. It shows him a spell to put the soldier to sleep while it has a mental battle with the mage. Then Abel goes over to fight the mage; the gem distracts the mage so his wards drop for Abel to attack.

- **Decided with the user:** the young soldier from the riverbank carries the lantern; being seen starts the fight early (no retry); the gem says it is a dragon during the mind battle.
- **Decided for slice 2:** Abel casts the sleep spell from where he hides; his only choice is how much strength to put in, on a slider like the push. During the mind battle Abel can lend the gem strength to make its hold last longer. Spells are cast with intention and words (the user's model is the magic of the Eragon books, without any of its words): the gem teaches each spell's word in an old tongue when Abel needs it; casting stays click, menu, slider, and Abel speaks the word. The push and the ward get words too. The old tongue is our own invention (no words from any book); the user can rename any word.
- **Slices:**
  1. *Woken and hidden* (built): `src/engine/night.ts`, `src/engine/sight.ts`, `src/data/night.ts`, `src/render/models/forest.ts`.
  2. *The sleep spell and the gem's hold* (built): at the fire the gem holds the mage 3 turns and says it is a dragon; Abel puts the young soldier to sleep from hiding (`huleth`, priced as m·c·ΔT in `src/engine/spells.ts`) and may lend the gem 10% a turn to stretch the hold. Words live in `src/data/words.ts`.
  3. *The mage fight* (next, to plan with the user): Abel goes after the mage; the gem's distraction drops his wards for one turn. Being seen starts this fight early, with the young soldier still awake.
- **For now,** the night ends on cards: "Seen", "He breaks free" (the hold ran out), "Asleep till morning" or "Dozing", each with "Play the night again" and "The riverbank". Collapsing during the hold, "Try again" starts from its first turn.
- **Carry into slice 3:**
  - The turns of hold left carry over (the card shows them): they are how long Abel has to reach the mage before he is free.
  - A dozing soldier wakes after `wakeIn` turns and should rejoin the fight; one asleep till morning stays down.
  - `slept` becomes a passing beat into the mage fight rather than an ending; `broke` starts the fight with the mage free and facing Abel.
  - Spending strength on lending trades against what Abel will need against the mage: the known deep-sleep route ends at 74%.
- **The words** so far: `voreth` (drive, the push), `ileth` (let go, the ward off), `huleth` (sleep). Our own; the user can rename any. Ideas: a word for a ward cast on purpose, and for the gem's distraction if Abel ever learns it.
- **The known hidden route:** two walks south-west into the hollow behind the old oak (`oakHollow`), then wait. Staying by the fire is seen on turn 3. Other spots may work: try them in play before calling the approach too easy or too hard.
- **The family sleeps through it all.** Whether Abel should wake them, and what they do in the fight, is open.

## The forest chapter (older ideas, nothing decided)

Deep in the old forest, Abel and his family are split up. They had agreed to meet in the town, so he goes on alone. There the voice reveals what it is, lends him strength, lets him sense what is around him and teaches him some basic magic.

- **How they split up (pick one):**
  - *The alarm (suggested):* the soldier who fled the riverbank comes back that night with a hunting party and hounds. The family slips downstream while Abel draws the hounds away: "The town. The east gate. Don't wait for us." The riverbank's ending causes the forest's trouble.
  - *The ford:* a swollen stream takes Abel's footing and carries him off alone. The river he used as a weapon turns on him.
  - *Smoke:* soldiers set fire to the undergrowth to flush them out; in the smoke the family goes one way and Abel the other.
- **The reveal:** alone at night, nearly out of strength, Abel is lent strength by the gem unasked. It is the first time it gives instead of takes. Then it tells him plainly: it hatched, lived minutes and was killed, and its mind went into the stone. It woke his magic early because it needed someone to carry it.
- **What the gem adds:**
  - *Lend:* a second bar, the gem's own store. Spells can draw on it, but it refills only while Abel rests. Spending it dims the gem and fades its voice, so the cost falls on a creature the player cares about.
  - *Sight:* a cheap action that shows hidden soldiers, hounds and animals through the trees as faint glows, with their next move, for one turn.
- **Basic magic it can teach,** one per set-piece and priced from physics like the push:
  - *Lift:* raise a fallen trunk to bridge a ravine (m·g·h).
  - *Light:* a small glow to find the trail (power × time); it also shows Abel to the hounds.
  - *Warmth:* dry off after a crossing or keep from freezing (m·c·ΔT); costly for what it does.
  - *Hush:* muffle his steps past a camp, paid per metre.
- **Possible set-pieces,** each a small tile like the riverbank:
  1. *The split:* hounds and torches close in. Push and the stream break the trail, and the family gets away.
  2. *The night:* no fight. The reveal, then Lend and Sight, tried on a wolf drawn by the blood.
  3. *The ravine:* lift a trunk across the gorge before a patrol arrives. Abel alone cannot afford it, so the gem's store matters.
  4. *The forest edge:* two soldiers watch the road to town. Sneak past (Sight, Hush) or fight. The town's lights show beyond, with no sign of the family yet.
- **To decide:**
  - The gem-mind's name. The design keeps names from books out of the game, so it needs a word of our own (for example *heartstone*), not the books' term.
  - Is Lend a second bar, or a refill between scenes?
  - One map or several short ones?
  - Where it sits: the design plans The Hollow as mission 1, before the riverbank. Build the forest first?

## The riverbank

- **The Rider beat:** after the first blow the young soldier (`RIVERBANK_RUNNER`) runs off the east edge and gets away; he is the forest chapter's alarm. The sergeant holds on turn 2 and charges on turn 3 (`TUNING.script.rushTurn`, up to `rushStep`), and the gem teaches the push as he commits to it.
- **Balance:** with only the sergeant left after the first blow, the known wins end near 61–62% strength (force, river, oak) and the branch route (ward never off) near 59%. Ward upkeep went from 12 to 20 kJ a turn so the branch stays the costliest; at 12 kJ it was the cheapest. The fight is now short (force wins on the first push turn): watch playtests for "too easy".
- **Thrown into another soldier** can no longer happen in the Riverbank, since only the sergeant is left to push. The rule and its tests stay for missions with more men.
- **Push direction is always straight away from Abel.** Positioning is the puzzle. A "pull" or aimed push would be a new verb: ask first.
- **Soldiers don't use the river or trees against Abel.** They only advance, swing and charge.
- **Clicks on figures win over the ground under them.** Q/E rotation solves hidden spots; a held key to force "walk here" might help.
- **The camera fits the whole tile.** Figures are small on a laptop; consider a closer default zoom that follows Abel.
- **From the two-run playtest, not fixed yet:**
  - A click menu can open over the thing you clicked.
  - Abel walks through fallen bodies; walks have no collision.
  - Two soldiers who commit to the same spot stack their red rings into one (no longer comes up in the Riverbank, where one soldier is left; matters for later missions).
  - Story lines that move on by themselves are easy to miss; consider a short log or a longer hold.

## Tech

- **Bundle** is about 700 kB (three.js). Fine for now.
- **Browser playtest** runs in software WebGL. After every step it fails if any two HUD boxes overlap or one runs off the screen, and on every story line if the click hint covers its words. The shortest win also runs on a phone-sized screen. One check follows the young soldier off the tile (gone from view, nothing left to click) and the sergeant's charge. The night's four routes (asleep till morning, dozing, the hold breaking, seen) check the cover tips, the hold's turn bar and the held mage's tip, the sleep spell's word in its menu and the end cards; and one check follows "Go on" from the riverbank's win into the night. A night route takes about two and a half minutes in software WebGL.
- **The backdrop** (cloud sea, forest far below, waterfall) costs about a third of each frame in software WebGL, which slows the playtest; on a real GPU it is negligible.
- **Start-up never leaves a blank page.** WebGL is tried with plainer settings if the first fail; if none open, a card gives the browser's reason and a Try again button. If the browser takes the view away mid-game, a card offers a reload and leaves by itself when the view returns. Shaders compile after the first paint, and large high-density screens draw within a pixel budget (`LOOK.render`). The browser playtest checks both cards.
