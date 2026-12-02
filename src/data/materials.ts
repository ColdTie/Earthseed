export interface Material {
  id: string;
  /** Specific heat by phase, J/(kg·°C). */
  specificHeat: { solid: number; liquid: number; gas: number };
  meltPoint: number; // °C
  boilPoint: number; // °C
  latentFusion: number; // J/kg
  latentVaporization: number; // J/kg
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
    meltPoint: 10_000, // wood burns rather than melts; fire arrives in Milestone 5
    boilPoint: 20_000,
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
