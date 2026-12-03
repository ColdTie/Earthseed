/**
 * Every tuning number in the game lives here. Energy is in joules.
 * Stat-based values use `base + perPoint * stat`.
 */
export const TUNING = {
  physics: {
    gravity: 9.8, // m/s²
    joulesPerKcal: 4184,
    airDensity: 1.2, // kg/m³
    airPushVolume: 3, // m³ of air moved by an untargeted push
    airCoupling: 0.5, // share of moving air's energy that reaches a body
    groundFriction: 0.5, // sliding friction, turns a shove into a slide distance
    casterMass: 70, // kg
    maxSlide: 2, // m: on firm ground a shove makes a mage stumble at most this far (ice has no limit)
    footing: 600, // J a standing mage braces away from any shove (none on ice): a light gust rocks them, it does not slide them
    /**
     * Heat and cool pay this share of the real thermal energy. Real heat costs dwarf
     * motion costs (a bucket of water vs. a thrown rock), so heat gets its own dial.
     * 1 = real physics.
     */
    heatScale: 0.03,
    /** Carrying a lifted load sideways over an aim costs mass × g × distance × this. */
    carryFactor: 0.1,
  },

  /**
   * Energy is in joules; the screen shows vael (1 vael = 100 kJ). The anchors from
   * DIRECTION.md are tests: the player holds about 80 vael, a thrown rock costs about
   * 0.3 vael, freezing a strip of river about 25 vael.
   */
  energy: {
    joulesPerVael: 100_000,
    maxBase: 5_000_000,
    maxPerStores: 500_000, // stores 6 → 8 MJ = 80 vael
    regenShareBase: 0.01, // share of max energy regained at the start of each own turn
    regenSharePerStores: 0.002, // stores 6 → 2.2% ≈ 1.8 vael a turn
    lowLine: 0.25, // below this share of max: Drained
    recoveryLine: 0.5, // climbing back above this after being Drained can trigger Rebound
    turnBudgetShare: null as number | null, // reserved: per-turn spend cap (off; one action per turn)
  },

  waste: {
    base: 2.0, // caster pays physics × waste
    min: 1.0,
  },

  distance: {
    linear: 0.02, // multiplier = 1 + linear·d + quadratic·d²
    quadratic: 0.004,
    maxRange: 15, // m
  },

  passives: {
    quickRecovery: {
      thresholdShare: 0.1, // spell must cost at least this share of max energy (about 8 vael)
      refundBase: 0.1, // share of the spell cost refunded
      refundPerStores: 0.02,
    },
    rebound: {
      wasteCutBase: 0.2, // share of the waste (not the physics) removed while active
      wasteCutPerFitness: 0.05,
      wasteCutMax: 0.9,
      durationTurns: 2,
      cooldownTurns: 2, // own turns after triggering before it can trigger again
    },
    composure: {
      guardBase: 10,
      guardPerMind: 5,
      keepShareBase: 0.3, // share of Guard kept while Drained
      keepSharePerMind: 0.05,
    },
  },

  spells: {
    sustainUpkeepShare: 0.25, // a held spell costs this share of its cast cost each turn
    slowlyTurns: 3,
    slowlySurcharge: 1.1,
    stopMinimum: 20_000, // J, cost floor for stop
  },

  wards: {
    budgetShare: 0.3, // prefight ward budget as a share of max energy
    setupWaste: 1.5, // energy paid per joule of ward pool
  },

  /** Ward weight (fix pass): standing wards cost something while they are up. */
  wardWeight: {
    regenCutPerShare: 1.5, // physical ward strength (as a share of max energy) × this = share of regen lost
    regenCutMax: 0.8, // regen never drops by more than this
    guardCutPerShare: 2.0, // elemental ward strength (share of max energy) × this = share of Guard lost
    guardCutMax: 0.6,
  },

  /** The sword: a physical strike, not magic (fix pass). */
  sword: {
    reach: 1.8, // m: you must stand this close to strike
    cost: 5_000, // J of body energy for a committed swing
    damage: 30_000, // J a cut takes from the body (× the hit factor, like a rock; solid wards stop it)
  },

  hits: {
    energyFactor: 3, // energy lost per joule of hit that gets through; a full-power boulder takes about 9.5 vael, close to what throwing it costs (gameplay pass: 6 ended fights in 2 rounds)
  },

  /** 3D scene: camera, lights, terrain and decoration. */
  scene: {
    cameraYawDeg: 45,
    cameraPitchDeg: 35.264, // true isometric
    fitMargin: 1.06, // breathing room around the tile
    zoomMin: 0.7,
    zoomMax: 3,
    zoomStep: 1.15,
    rotateEaseSeconds: 0.45,
    hemiIntensity: 1.6,
    sunIntensity: 2.4,
    sunDirection: { x: -0.55, y: 1, z: 0.35 },
    shadowMapSize: 2048,
    terrainCell: 0.5, // m per terrain grid cell
    terrainJitter: 0.05, // m of random bump on the grass
    underside: 1.1, // extra jagged depth below the soil bands
    grassTufts: 260,
    pebbles: 80,
    decorClearance: 0.5, // m kept clear around props, trees and mages
  },

  /** Rapier physics for the arena (visual only until Milestone 5). */
  physics3d: {
    gravity: -9.81,
    fixedStep: 1 / 60,
    friction: 0.8,
    restitution: 0.05,
    linearDamping: 0.15,
    angularDamping: 0.6,
    settleSteps: 240,
    dropHeight: 0.05, // m above the ground when spawned
  },

  /** HUD and spell UI. */
  ui: {
    defaultPower: 0.5, // until the power slider (Milestone 4)
    ringRadius: 150, // SVG units in a 400×400 circle
    runeRadius: 22,
    groupGapDeg: 16, // gap between verb, target and modifier arcs
    flickerHz: 3, // cost preview and Drained glow flicker
    glowMin: 0.15,
    glowMax: 1.6,
    glowFlickerDepth: 0.45,
    feedLines: 3,
    maxSigils: 9,
    maxRecent: 4, // recent spells kept up front in the sigil bar
    ringMaxRadius: 164, // the ring grows out to here before the runes shrink
    runePad: 6, // SVG units between neighbouring rune discs
    runeMinScale: 0.5, // runes never shrink below this as the ring fills
    powerStep: 0.05, // [ and ] nudge
    pickRadiusPx: 28, // click tolerance around a candidate
    dimFactor: 0.55, // scene light while choosing targets
    ghostSegments: 24,
    ghostDash: 0.25, // m
    flingAngleDeg: 30, // launch angle for an unaimed throw ghost
    flingMaxRange: 30, // m
    animThrow: 0.7, // s
    animLift: 0.6,
    animSlide: 0.55,
    walkSpeed: 3.2, // m/s on screen
    animTopple: 0.9,
    animBurnAway: 0.8,
  },

  /** The world reacting to spells (Milestone 5). */
  world: {
    iceFriction: 0.06, // sliding friction on a frozen puddle
    fireRounds: 3, // rounds a wood object burns before it is gone
    fireDamage: 250_000, // J lost at the start of a turn next to a fire (wards don't help)
    fireReach: 1.0, // m beyond the burning object's footprint
    toppleHitRadius: 0.7, // m either side of a falling tree's line
    dropHitRadius: 0.8, // m: a dropped load lands on anyone this close to it
    wornHeatShare: 1.0, // share of a worn item's real heat (vs body temperature) that reaches the wearer
    bodyTemperature: 37,
    riverCurrentChance: 0.5, // hidden roll: the current catches a dunked mage
    riverDamage: 300_000, // J lost when the current catches you
    riverCarryMargin: 1.2, // m past the far bank where the current drops you
    riverScrambleMargin: 0.4, // m past the near bank when you scramble out
    // Holding the river (spec 3.4): flowing water is held, not stopped. A held strip pays the
    // kinetic energy of a turn's worth of flow, times a factor, because motion costs are tiny next
    // to heat and holding a river must threaten collapse to be the danger the spec describes.
    riverFlowSpeed: 1.5, // m/s
    riverFlowMass: 26_000, // kg of water a strip passes in one turn
    flowHoldFactor: 4, // multiplier on that kinetic energy (about 1.2 vael a strip before waste)
    riverSurgeDamage: 500_000, // J lost to the surge when a held river is let go
    riverSurgeCarry: 3.0, // m downstream the surge carries a mage before they are thrown out
    riverTemperature: 8, // °C the river runs at (and returns to when the surge smashes its ice)
    soakedTurns: 1,
    soakedWaste: 1.0, // added to the waste multiplier while Soaked
    // Fire spread (spec 9.1): at the end of each round every fire rolls to jump to what can burn nearby.
    fireSpreadChance: 0.45, // base chance per neighbour per round
    fireSpreadReach: 1.6, // m between footprints
    fireDownwind: 0.9, // chance multiplier gained straight downwind (and lost straight upwind)
    fireSteerReach: 3.5, // m: how far "push fire" can make flames leap
    // Clouds block sight and drift with the wind.
    smokeRadius: 1.3,
    smokeRounds: 2,
    steamRadius: 1.0, // plus steamPerKg × √kg
    steamPerKg: 0.3,
    steamRounds: 2,
    fogRadius: 2.0,
    fogRounds: 3,
    fogSlowlyRounds: 2, // extra rounds a fog made "slowly" lingers
    fogCoolDelta: 8, // °C the air must drop for fog to form
    cloudThin: 0.3, // m of radius a cloud loses each round
    windRounds: 3,
    windDrift: 1.5, // m clouds drift downwind each round
    gustRadius: 2.0, // m around the aim a gust clears clouds and shoves mages
    gustCarry: 3.0, // m a gust pushes a cloud
    // Hot plates: heated stone nobody steps on.
    hotPlateTemp: 80, // °C
    hotPlateRounds: 3,
    // Modifiers.
    narrowMass: 4, // kg: the part of a target a `narrow` spell works on (a kettle's worth)
    wideRadius: 3, // m: `wide` also takes every match this close to the chosen target
    airVolume: 40, // m³ of air an `air` spell moves, heats or cools (a bank)
    airWide: 3,
    airNarrow: 0.3,
    airTemperature: 15, // °C
    // The river in strips.
    riverStripMass: 90, // kg: the skin of a strip that freezes into a crossing (or lifts as a wall)
    riverStripSpacing: 2.0, // m along the centre line
    riverStripRadius: 1.4, // m (a little wider than the river, so a frozen strip spans bank to bank)
  },

  /** Enemy decisions (Milestone 6). */
  ai: {
    powers: [0.35, 0.65, 1] as readonly number[], // slider settings the AI tries
    damageWeight: 1, // per joule of energy a foe loses
    wardWeight: 0.6, // per joule of ward strength a foe loses (wearing wards down)
    knockoutBonus: 15_000_000,
    edgeBonus: 2_250_000, // value of shoving a foe from the middle right to the edge
    edgeScale: 2.5, // m: how quickly edge danger rises
    riverScale: 1.0, // m: how quickly river danger rises near the bank
    riverBonus: 600_000, // shoving a foe into the river
    blockValue: 900_000, // re-raising a missing ward
    blockPower: 0.15,
    releaseValue: 1.5, // × the upkeep a release saves
    waitValue: 40_000,
    safetyMargin: 0.08, // share of max energy kept above the low line
    cheapShare: 0.08, // when low, only spells below this share of max
    pickBand: 0.1, // choose randomly among options within 10% of the best
    stepPauseMs: 900, // pause between enemy actions on screen
    safetyWeight: 1_900_000, // how much an AI mage dislikes standing near the edge or the river
    keepIntentBonus: 225_000, // preference for spots where its committed move still works
    rangeWeight: 110_000, // per metre outside its preferred distance from foes
    nearRange: 6, // m: 'near' mages like to be at most this far from a foe
    farRange: 9, // m: 'far' mages like to be at least this far
    moveMinGain: 75_000, // only walk if the new spot is clearly better
    repeatPenalty: 150_000, // doing last turn's move again scores this much less, so enemies vary
    saveValue: 3_000_000, // putting out a fire on their own bank beats any attack short of a knockout; setting one there costs the same
    guardWeight: 160_000, // per metre an enemy stands from the villagers' way (goal: stop them)
    fleeShare: 0.12, // enemies that can flee run when below this share of max energy
  },

  /** Villagers and goals (spec 8.1). */
  /** Drawing life (spec 6): only the player can; each draw rolls for the source's death. */
  life: {
    drawRange: 2.5, // m: the source must be beside the caster
    pineLifePerMetre: 1_000_000, // J of life per metre of pine (a 3 m pine holds about 30 vael)
    grassLife: 300_000, // J in a patch of grass (3 vael)
    deathBase: 0.04, // chance a source dies from any draw at all
    deathScale: 0.9, // added chance at a full draw, scaled by (share drawn)^deathPower
    deathPower: 2,
    debtPerDeath: 2_000_000, // J of life debt a death adds on top of what was drawn
    /** The forest pays for debt on later maps: one source withers before the fight per this much debt. */
    witherPerDebt: 5_000_000, // J (50 vael; about one killed pine)
    witherMaxShare: 0.6, // never more than this share of the map's sources
    /** Ending tiers (spec 6): the hidden count the forest keeps. */
    debtTiers: { stained: 5_000_000, hollow: 20_000_000 }, // J
  },
  villagers: {
    speed: 3, // m walked at the end of each round when the way is clear
    fear: 3, // m: an enemy mage this close (and able to see them) stops them
    fireFear: 1.0, // m beyond a fire's footprint they will not pass
    arrive: 0.4, // m from the safe point counts as safe
    sampleStep: 0.25, // m between checked points along their way
  },

  /** Scrying and mind defense (spec 7). */
  scry: {
    joulesPerGuard: 18_000, // one reveal step costs Guard × this
    rollSpread: 0.15, // hidden roll: effective spend ±15%
    layers: 5, // wards, energy, intent, stats, name
    defaultSpend: 900_000,
    spendStep: 50_000, // slider step in the scry panel
    glowGuardFree: 30, // Guard up to this does not dim the glow
    glowGuardSpan: 40, // Guard above that dims the glow over this range
    glowMaxDim: 0.75,
  },

  /** Mind duels (spec 7.4) and broken minds (spec 6.2). */
  duel: {
    reach: 2.5, // m: a mind is met at arm's length
    joulesPerStrength: 18_000, // J of commit per point of strength (the scry step, so Guard and stake share a scale)
    wobble: 0.2, // hidden roll on an enemy's stake: ±20%
    defaultEnemyShare: 0.12, // share of its spare energy an enemy stakes when its profile says nothing
    breakTurns: 3, // the winner's turns a broken mind stays open
    defaultCommit: 600_000, // J, the slider's starting stake
    commitStep: 50_000,
    debtPerPersonDraw: 3_000_000, // J of life debt every draw from a person adds (spec 6.2: heavily)
    /** A duel won by at least this much strength also gives up the loser's true name (spec 6.3). */
    nameMargin: 40,
  },

  /** Counter casters (spec 8.2): a held reaction that unravels the next spell aimed at its holder. */
  counter: {
    poolShare: 0.12, // share of max energy an AI counter-caster is ready to spend on one counter
    aiValue: 1_400_000, // how much an AI counter-caster likes holding a counter instead of attacking
  },

  /** Hazard arenas (spec 8.2): standing mist lasts the whole fight. */
  arena: {
    standingRounds: 999,
  },

  /** Walking (fix pass). Free: distance per turn is the only limit. */
  movement: {
    reach: 3, // m from where the turn began
    soakedShare: 0.5, // Soaked mages reach half as far
    bodyRadius: 0.4, // m kept clear of obstacles and other mages
    blockingMass: 50, // kg: props at least this heavy block walking
    pathStep: 0.1, // m between checked points along a path
    samples: 16, // spots the AI and the UI consider within reach
  },

  rounds: {
    count: 3,
    winMargin: 0.15, // (unused since harm decides) energy-share lead
    harmMarginMin: 375_000, // J: after the last round, the side that dealt more harm wins by at least this…
    harmMarginShare: 0.15, // …and by at least this share of the larger total; otherwise sudden death
    initiativeDie: 20,
  },
} as const;

export type Tuning = typeof TUNING;
