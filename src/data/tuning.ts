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
    heatScale: 0.01,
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
    base: 3.0, // caster pays physics × waste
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

  hits: {
    energyFactor: 3.0, // energy lost per joule of hit that gets through (the body pays to absorb the blow)
  },

  rounds: {
    count: 3,
    winMargin: 0.15, // energy-share lead needed to win after the last round
    initiativeDie: 20,
  },
} as const;

export type Tuning = typeof TUNING;
