/** Every number the rules use. Energy is in joules; the UI shows it as a share of Abel's body. */
export const TUNING = {
  physics: {
    gravity: 9.8, // m/s²
    /** Ground friction for a shoved body sliding and tumbling. */
    slideFriction: 0.6,
  },

  body: {
    /** Abel's whole strength. */
    abelMax: 150_000, // J
    /** Below this share the voice warns him. */
    lowShare: 0.25,
    /**
     * The body curve: raw physics effort is squeezed onto the body so a useful spell
     * costs a felt share. cost = bodyAnchor × (raw / rawAnchor) ^ exponent.
     */
    rawAnchor: 4_000, // J
    bodyAnchor: 16_000, // J
    exponent: 0.5,
    /** An untrained caster wastes this multiple of the physics. */
    waste: 2,
  },

  move: {
    /** How far Abel may walk on his turn. */
    abelStep: 3, // m
    /** How far a soldier closes on its turn. */
    soldierStep: 3, // m
    /** Bodies keep at least this far apart. */
    personRadius: 0.4, // m
  },

  branch: {
    /** Reach of a branch strike, measured centre to centre. */
    reach: 1.8, // m
    /** Effort of swinging it. */
    swingCost: 2_000, // J
    /** The accidental ward that forms on the first blow: Abel pours far too much in. */
    shellFormCost: 20_000, // J
    /**
     * Holding the ward around the branch, every turn. Set so that keeping it on stays the
     * costliest way to win, even with only the sergeant left to beat.
     */
    shellUpkeep: 20_000, // J per turn
    /** Hits dealt to a soldier: bare branch, warded branch. */
    bareHits: 1,
    shelledHits: 2,
  },

  push: {
    /** Range of the pressure blast. */
    range: 7, // m
    /** Launch speed given to the target at the lowest and highest force. */
    minSpeed: 3, // m/s
    maxSpeed: 9, // m/s
    /** A shove this long knocks a man off his feet. */
    knockdownDistance: 2, // m
    /** A blast that launches a man at least this fast knocks him out cold, wherever he lands. */
    knockoutSpeed: 7, // m/s
  },

  soldier: {
    massKg: 95, // a man in a padded coat with a sword
    hits: 2,
    /** Soldier turns a dazed man stays down: his own next turn, then he rises on the one after. */
    dazedTurns: 2,
    /** A sword swing lands on anyone within this of the spot it was aimed at. */
    swingZone: 1.3, // m
    /** Reach of a sword from where the soldier ends his step. */
    swordReach: 1.5, // m
    /** Harm of one sword hit to Abel, before the roll. */
    swingHarm: 12_000, // J
    /** The hidden roll scales harm between these. */
    harmRollMin: 0.85,
    harmRollMax: 1.15,
    /** Soldiers stop this far short of Abel when they advance. */
    advanceStop: 1.2, // m
    /** How far the sergeant covers when he charges: twice a normal step. */
    rushStep: 6, // m
  },

  script: {
    /**
     * After the first blow the young soldier runs and the sergeant holds back. On this turn he
     * charges, and the gem teaches the push.
     */
    rushTurn: 3,
    /** With the ward still on below this share of strength, the gem tells him to turn it off. */
    shellWarnShare: 0.4,
  },

  night: {
    /** How far the young soldier's lantern lights the ground around him. */
    lanternReach: 6, // m
    /** When the men reach the fire, the gem can hold the mage, mind to mind, for this many of Abel's turns. */
    holdTurns: 3,
    /** Strength Abel lends the gem for one more turn of its hold. He can lend once a turn. */
    lendCost: 15_000, // J
  },

  sleep: {
    /** Reach of the sleep spell. */
    range: 7, // m
    /**
     * Sleep comes on as the warmth of the blood in the head shifts, and the spell pays for that heat:
     * mass × specific heat × degrees, with an untrained caster's waste, through the body curve.
     */
    headMassKg: 1.4,
    specificHeat: 3_600, // J/(kg·K), blood
    /** The slider runs between these shifts. */
    minDegrees: 0.3, // K
    maxDegrees: 1.0, // K
    /** A shift this large keeps him asleep till morning. */
    deepDegrees: 0.8, // K
    /** Short of that he only dozes, this many of Abel's turns for each degree of shift. */
    dozeTurnsPerDegree: 7,
  },

  rng: {
    seed: 20261204,
  },
} as const;
