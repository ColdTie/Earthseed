export interface Material {
  id: string;
  /** Specific heat by phase, J/(kg·°C). */
  specificHeat: { solid: number; liquid: number; gas: number };
  meltPoint: number; // °C
  boilPoint: number; // °C
  latentFusion: number; // J/kg
  latentVaporization: number; // J/kg
  /** Burns once a spot reaches this temperature (°C). */
  ignitionPoint?: number;
  /** Mass (kg) of the spot that must be heated to set it alight. */
  ignitionMass?: number;
  /** Rounds it burns before it is gone (default: TUNING.world.fireRounds). */
  burnRounds?: number;
}

export const MATERIALS: Record<string, Material> = {
  water: {
    id: 'water',
    specificHeat: { solid: 2100, liquid: 4186, gas: 2010 },
    meltPoint: 0,
    boilPoint: 100,
    latentFusion: 334_000,
    latentVaporization: 2_260_000,
  },
  stone: {
    id: 'stone',
    specificHeat: { solid: 840, liquid: 1000, gas: 1000 },
    meltPoint: 1200,
    boilPoint: 2800,
    latentFusion: 400_000,
    latentVaporization: 5_000_000,
  },
  wood: {
    id: 'wood',
    specificHeat: { solid: 1700, liquid: 1700, gas: 1700 },
    meltPoint: 10_000, // wood burns rather than melts
    boilPoint: 20_000,
    latentFusion: 0,
    latentVaporization: 0,
    ignitionPoint: 260,
    ignitionMass: 0.2,
  },
  /** Living wood: sap-wet, it will not catch; its life can be drawn (spec 6). */
  greenwood: {
    id: 'greenwood',
    specificHeat: { solid: 2400, liquid: 2400, gas: 2400 },
    meltPoint: 10_000,
    boilPoint: 20_000,
    latentFusion: 0,
    latentVaporization: 0,
  },
  iron: {
    id: 'iron',
    specificHeat: { solid: 450, liquid: 820, gas: 820 },
    meltPoint: 1538,
    boilPoint: 2862,
    latentFusion: 247_000,
    latentVaporization: 6_090_000,
  },
  silver: {
    id: 'silver',
    specificHeat: { solid: 235, liquid: 310, gas: 310 },
    meltPoint: 962,
    boilPoint: 2162,
    latentFusion: 105_000,
    latentVaporization: 2_390_000,
  },
  timber: {
    id: 'timber', // house beams and thatch: catches like wood, burns long
    specificHeat: { solid: 1700, liquid: 1700, gas: 1700 },
    meltPoint: 10_000,
    boilPoint: 20_000,
    latentFusion: 0,
    latentVaporization: 0,
    ignitionPoint: 260,
    ignitionMass: 0.5,
    burnRounds: 5,
  },
  grass: {
    id: 'grass', // dry grass: catches from almost nothing and is gone in a round or two
    specificHeat: { solid: 1700, liquid: 1700, gas: 1700 },
    meltPoint: 10_000,
    boilPoint: 20_000,
    latentFusion: 0,
    latentVaporization: 0,
    ignitionPoint: 230,
    ignitionMass: 0.05,
    burnRounds: 2,
  },
  air: {
    id: 'air',
    specificHeat: { solid: 1005, liquid: 1005, gas: 1005 },
    meltPoint: -1000,
    boilPoint: -900,
    latentFusion: 0,
    latentVaporization: 0,
  },
  flesh: {
    id: 'flesh',
    specificHeat: { solid: 3500, liquid: 3500, gas: 3500 },
    meltPoint: -1000,
    boilPoint: 10_000,
    latentFusion: 0,
    latentVaporization: 0,
  },
};
