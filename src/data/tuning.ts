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
    /**
     * Heat and cool pay this share of the real thermal energy. Real heat costs dwarf
     * motion costs (a bucket of water vs. a thrown rock), so heat gets its own dial.
     * 1 = real physics.
     */
    heatScale: 0.1,
  },

  energy: {
    maxBase: 60_000,
    maxPerStores: 8_000,
    regenShareBase: 0.03, // share of max energy regained at the start of each own turn
    regenSharePerStores: 0.005,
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
      thresholdShare: 0.2, // spell must cost at least this share of max energy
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
    stopMinimum: 500, // J, cost floor for stop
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
    cost: 1_500, // J of body energy for a committed swing
    damage: 5_000, // J a cut takes from the body (× the hit factor, like a rock; object wards stop it)
  },

  hits: {
    energyFactor: 3.0, // energy lost per joule of hit that gets through (the body pays to absorb the blow)
  },

  /** 3D scene: camera, lights, terrain and decoration. */
  scene: {
    cameraYawDeg: 45,
    cameraPitchDeg: 35.264, // true isometric
    fitMargin: 1.2, // breathing room around the tile
    viewLift: 0.07, // share of the view height the tile sits above centre, clear of the spell circle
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
    ringRadius: 160, // SVG units in a 400×400 circle
    runeRadius: 21,
    groupGapDeg: 14, // gap between verb, target and modifier arcs
    flickerHz: 3, // cost preview and Drained glow flicker
    glowMin: 0.15,
    glowMax: 1.6,
    glowFlickerDepth: 0.45,
    feedLines: 3,
    maxSigils: 9,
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
    fireDamage: 4_000, // J lost at the start of a turn next to a fire (wards don't help)
    fireReach: 1.0, // m beyond the burning object's footprint
    toppleHitRadius: 0.7, // m either side of a falling tree's line
    riverCurrentChance: 0.5, // hidden roll: the current catches a dunked mage
    riverDamage: 6_000, // J lost when the current catches you
    riverCarryMargin: 1.2, // m past the far bank where the current drops you
    riverScrambleMargin: 0.4, // m past the near bank when you scramble out
    soakedTurns: 1,
    soakedWaste: 1.0, // added to the waste multiplier while Soaked
  },

  /** Enemy decisions (Milestone 6). */
  ai: {
    powers: [0.35, 0.65, 1] as readonly number[], // slider settings the AI tries
    damageWeight: 1, // per joule of energy a foe loses
    wardWeight: 0.6, // per joule of ward strength a foe loses (wearing wards down)
    knockoutBonus: 200_000,
    edgeBonus: 30_000, // value of shoving a foe from the middle right to the edge
    edgeScale: 2.5, // m: how quickly edge danger rises
    riverScale: 1.0, // m: how quickly river danger rises near the bank
    riverBonus: 8_000, // shoving a foe into the river
    blockValue: 12_000, // re-raising a missing ward
    blockPower: 0.15,
    releaseValue: 1.5, // × the upkeep a release saves
    waitValue: 500,
    safetyMargin: 0.08, // share of max energy kept above the low line
    cheapShare: 0.08, // when low, only spells below this share of max
    pickBand: 0.1, // choose randomly among options within 10% of the best
    stepPauseMs: 900, // pause between enemy actions on screen
    safetyWeight: 25_000, // how much an AI mage dislikes standing near the edge or the river
    keepIntentBonus: 3_000, // preference for spots where its committed move still works
    rangeWeight: 1_500, // per metre outside its preferred distance from foes
    nearRange: 6, // m: 'near' mages like to be at most this far from a foe
    farRange: 9, // m: 'far' mages like to be at least this far
    moveMinGain: 1_000, // only walk if the new spot is clearly better
    repeatPenalty: 0.6, // share of an option's value lost by casting the same spell as last turn
    bridgeValue: 600_000, // burning the bridge while villagers still need it
    grassValue: 150_000, // per dry patch set alight near a villager's route
    grassNear: 4, // m: how close to a villager a patch must be to count
    fireDanger: 1.5, // m beyond a fire's footprint an AI mage dislikes standing
    dropDanger: 40_000, // value lost standing under something held up (wary mages only)
  },

  /** Scrying and mind defense (spec 7). */
  scry: {
    joulesPerGuard: 250, // one reveal step costs Guard × this
    rollSpread: 0.15, // hidden roll: effective spend ±15%
    layers: 4, // wards, energy, intent, stats
    defaultSpend: 15_000,
    glowGuardFree: 30, // Guard up to this does not dim the glow
    glowGuardSpan: 40, // Guard above that dims the glow over this range
    glowMaxDim: 0.75,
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

  /** What the player sees. Joules stay internal. */
  display: {
    joulesPerVael: 100_000, // 1 vael = 0.1 MJ
  },

  /** Modifiers that change a spell's reach (new direction). */
  modifiers: {
    wideScale: 1.8, // area spells (fog, gusts, splashes) grow by this
    wideRadius: 3, // m: a wide spell also takes every match this close to a chosen target
    narrowScale: 0.5, // area spells shrink by this
    narrowWaste: 0.8, // a narrow spell wastes less (× the waste)
  },

  /** `fuel`: pay for a spell with a fire's heat instead of your body. */
  fuel: {
    drawEfficiency: 0.6, // usable energy per joule of heat drawn out of the flames
    floorTemp: 20, // °C: heat can't be drawn below this
  },

  /** The world reacting by itself: fire, clouds, falling things (new direction). */
  reactions: {
    // Fire.
    burnRounds: { wood: 3, grass: 2 } as Readonly<Record<string, number>>, // rounds a material burns before it is gone
    fireMass: { wood: 40, grass: 4 } as Readonly<Record<string, number>>, // kg of burning material a cool or heat spell must change
    burningHeat: 40, // °C above its ignition point that a burning thing sits at
    spreadGap: 0.9, // m: fire jumps this far beyond both footprints
    spreadChance: 0.6, // hidden roll per neighbour each round
    windBonus: 0.35, // added downwind…
    windPenalty: 0.4, // …taken away upwind
    smotherCost: 4_000, // J: physics floor for "stop fire" / "stop air" per fire
    // Hot plates: hot stone or metal scalds whoever stands by it.
    scaldTemp: 80, // °C
    scaldReach: 0.6, // m beyond the footprint
    airTemp: 12, // °C: what hot things cool back toward
    coolShare: 0.5, // share of the gap to the air a hot, unburning thing loses each round
    // Clouds block sight.
    smokeRadius: 1.4, // m
    smokeOffset: 1.2, // m downwind of the fire
    smokeLinger: 1, // rounds a smoke cloud lasts after its fire goes out
    steamTemp: 95, // °C: water this hot throws off steam
    steamRadiusBase: 1.2, // m
    steamRadiusPerKg: 0.02, // m per kg of hot water…
    steamRadiusMax: 3.2, // …up to this
    steamRounds: 2,
    fogAirMass: 120, // kg of air a "cool air" spell chills into fog
    fogRadius: 2.2, // m
    fogRoundsBase: 1,
    fogRoundsPerDegree: 0.05, // a colder fog lasts longer
    clearRadius: 2.5, // m: "heat air" or "lift air" burns off clouds this close
    // Gusts ("push air"): what they carry.
    gustVolume: 3, // m³ (same as TUNING.physics.airPushVolume)
    gustHalfWidth: 1.2, // m either side of the gust's line
    gustOvershoot: 3, // m past the aim the gust still carries
    gustCloudShift: 4, // m a cloud in the gust is blown along
    gustFireReach: 3.5, // m downwind a gust can carry flames
    gustMinSpeed: 12, // m/s needed to carry flames
    // Falling things (released lifts): no ward is written against them.
    dropRadius: 1.2, // m
    splashRadius: 2.0, // m: falling water douses fires this close
    waterWallRadius: 1.6, // m: held water stops fire spreading this close
    sprayTemp: 20, // °C: what the spray from held water cools a thing to when it stops it catching
  },

  /**
   * How spells weigh on the body (scenarios opt in through their rules).
   * Physics still sets the order (heavier, farther, hotter cost more); the curve squeezes
   * it so a useful spell costs a felt share of the body, roughly 5–35%.
   */
  body: {
    curve: { anchor: 3_000_000, exponent: 0.4 }, // J: a spell that costs 30 vael raw costs 30 vael
    fatigue: 0.5, // cost × 1.5 when nearly empty, × 1.25 at half
    strain: [1, 1.5, 2, 3], // cost multiplier for the 1st, 2nd, 3rd, 4th+ action in one turn
    regenScale: 0.4, // regen per turn is small next to a spell: energy is a budget for the whole crisis
  },

  /** Crisis encounters: forecast and score. */
  crisis: {
    forecastBeats: 2, // how many coming beats the player is shown
    strengthStar: 0.6, // share of max energy left for the third star
  },

  /** "The burning village" prototype scenario. Energy is at real-world scale here (vael). */
  village: {
    playerEnergy: 8_000_000, // 80 vael
    wildEnergy: 5_000_000, // 50 vael
    fireDamage: 600_000, // J at the start of a turn next to a fire (wards don't help)
    scaldDamage: 300_000, // J at the start of a turn on a hot plate
    riverDamage: 1_000_000, // J when the current catches you
    fallFactor: 50, // energy lost per joule of a falling thing's impact
    shoveFactor: 0.5, // gusts slide mages half as far (air push was too dominant)
    playerWard: 200_000, // J object ward set before the fight
    villagerStep: 3.5, // m a villager walks each round
    villagerFear: 0.7, // m beyond a fire's footprint a villager won't walk into
    villagerSafeX: -3.6, // west of this, a villager is safe
    rounds: 7, // the villagers must be across by the end of this round
    needed: 3, // villagers that must reach safety (of 4)
    doorFireRadius: 3.2, // m: grass that catches around Hanna's door in round 2
    sparkRadius: 1.9, // m: west-meadow grass that catches in round 3
    windLater: { x: 0.9, y: -0.2 }, // m per round: the wind after it swings in round 4
    wind: { x: -0.8, y: 0.3 }, // m per round: clouds drift with it, fire leans into it
    riverStripMass: 400, // kg of river a spell grabs (lift, push)
    riverIceMass: 25, // kg of surface water a heat or cool spell changes on a river strip
    riverStripLength: 1.6, // m along the river per strip
    iceBankOverlap: 0.3, // m a frozen strip reaches past the water's edge onto the bank
    villagerSpacing: 0.35, // m between villagers side by side at a crossing
    grassSpacing: 1.6, // m between dry-grass patches
    grassMass: 6, // kg per patch
    grassClear: 1.25, // m kept clear of the cobbled path
  },

  rounds: {
    count: 3,
    winMargin: 0.15, // (unused since harm decides) energy-share lead
    harmMarginMin: 5_000, // J: after the last round, the side that dealt more harm wins by at least this…
    harmMarginShare: 0.15, // …and by at least this share of the larger total; otherwise sudden death
    initiativeDie: 20,
  },
} as const;

export type Tuning = typeof TUNING;
