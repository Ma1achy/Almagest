// What a rock is made of, and how strong, soluble and porous it is. Nothing here says how it looks: no cracks, pits, coats or stones. Those come from the operators.
import type { Mineral } from '../land-kinds/light.ts';
type Mix = Partial<Record<Mineral, number>>;
export interface Stone {
  /** minerals by volume, and the ones left when it has decayed */ of: Mix; rest: Mix;
  /** crystal or grain width, m, and which crystals show one by one */ grain: number; show?: [Mineral, number][]; /** share of small dark flakes */ flakes?: number;
  /** tensile strength MPa */ strength: number; rho: number; /** 0..1 */ porous: number; /** dissolves whole, 0 quartz .. 1 lime, 3 salt */ soluble: number; /** decays to clay, over basalt = 1 */ react: number; /** iron that can rust, share */ iron: number;
  /** laid down in beds: mean thickness m, how much strength differs from bed to bed 0..1, laminae m, slope of sloping laminae */ beds?: { L: number; vary: number; lam: number; cross: number; dip: readonly [number, number]; tone: number };
  /** splits along planes this far apart, m, dipping so (rise over run, direction) */ cleave?: { t: number; dip: number; way: number };
  /** set from melt: seconds that crystals need (glass if cooled sooner), mass share of gas */ melt?: { wait: number; gas: number };
  /** what the grains are when they come loose: width m */ loose: number;
}
/** Tensile strengths and porosities: textbook ranges (PRIOR). */
export const STONES = {
  sandstone: { of: { quartz: 0.84, orthoclase: 0.06, haematite: 0.022, goethite: 0.045, illite: 0.05 }, rest: { quartz: 0.72, clay: 0.10, illite: 0.08, goethite: 0.09, haematite: 0.026 }, grain: 0.0003, strength: 4, rho: 2300, porous: 0.18, soluble: 0.05, react: 0.12, iron: 0.03, beds: { L: 0.9, vary: 0.75, lam: 0.022, cross: 0.34, dip: [0.045, 0.6], tone: 0.13 }, loose: 0.0003 },
  granite: { of: { quartz: 0.30, orthoclase: 0.33, albite: 0.27, biotite: 0.10 }, rest: { quartz: 0.42, orthoclase: 0.24, clay: 0.24, goethite: 0.07 }, grain: 0.0055, show: [['quartz', 0.30], ['orthoclase', 0.36], ['albite', 0.34]], flakes: 0.10, strength: 9, rho: 2650, porous: 0.01, soluble: 0.01, react: 0.3, iron: 0.08, loose: 0.004 },
  basalt: { of: { albite: 0.50, augite: 0.25, magnetite: 0.13, volcanicGlass: 0.10, biotite: 0.02 }, rest: { clay: 0.40, illite: 0.2, goethite: 0.20, haematite: 0.07, magnetite: 0.05 }, grain: 0.0012, show: [['augite', 0.62], ['albite', 0.32], ['forsterite', 0.06]], strength: 11, rho: 2900, porous: 0.05, soluble: 0.02, react: 1, iron: 0.5, melt: { wait: 60, gas: 0.0016 }, loose: 0.002 },
  obsidian: { of: { volcanicGlass: 1 }, rest: { clay: 0.7, opal: 0.3 }, grain: 0, strength: 18, rho: 2400, porous: 0, soluble: 0.02, react: 0.25, iron: 0.03, melt: { wait: 2e7, gas: 0.0000008 }, loose: 0.01 },
  slate: { of: { illite: 0.55, chlorite: 0.2, quartz: 0.15, graphite: 0.10 }, rest: { illite: 0.6, clay: 0.25, goethite: 0.05, quartz: 0.1 }, grain: 0, strength: 8, rho: 2750, porous: 0.01, soluble: 0.02, react: 0.25, iron: 0.12, cleave: { t: 0.012, dip: 0.55, way: 1.1 }, loose: 0.01 },
  limestone: { of: { calcite: 0.83, dolomite: 0.1, illite: 0.05, humus: 0.008 }, rest: { clay: 0.7, goethite: 0.16, haematite: 0.06, quartz: 0.08 }, grain: 0, strength: 6, rho: 2650, porous: 0.04, soluble: 1, react: 0.1, iron: 0.02, beds: { L: 0.7, vary: 0.35, lam: 0, cross: 0, dip: [0.02, 2], tone: 0.05 }, loose: 0.001 },
  salt: { of: { halite: 0.94, gypsum: 0.03, clay: 0.03 }, rest: { clay: 0.8, gypsum: 0.2 }, grain: 0.004, strength: 1.5, rho: 2160, porous: 0.05, soluble: 3, react: 0, iron: 0, loose: 0.001 },
  silt: { of: { illite: 0.5, clay: 0.18, quartz: 0.24, calcite: 0.07, goethite: 0.012 }, rest: { clay: 0.7, quartz: 0.2, goethite: 0.06 }, grain: 0, strength: 0.6, rho: 1900, porous: 0.35, soluble: 0.1, react: 0.2, iron: 0.05, beds: { L: 0.12, vary: 0.3, lam: 0.004, cross: 0, dip: [0, 0], tone: 0.06 }, loose: 0.00002 },
  // water ice as a rock: at 94 K about as strong as sandstone (tensile 1 to 3 MPa warm, more when cold; PRIOR). Darkened by a little organic matter.
  ice: { of: { ice: 0.55, snow: 0.15, tholin: 0.24, graphite: 0.06 }, rest: { ice: 0.4, tholin: 0.6 }, grain: 0.004, strength: 3, rho: 930, porous: 0.05, soluble: 0.0, react: 0, iron: 0, beds: { L: 0.9, vary: 0.75, lam: 0.022, cross: 0.34, dip: [0.045, 0.6], tone: 0.13 }, loose: 0.002 },
  // the ice of a glacier: clear and bubbly layers tilted by flow
  glacier: { of: { ice: 0.62, snow: 0.36, illite: 0.02 }, rest: { ice: 1 }, grain: 0.012, strength: 1, rho: 900, porous: 0.03, soluble: 0, react: 0, iron: 0, beds: { L: 0.8, vary: 0.3, lam: 0.09, cross: 0, dip: [1.6, 1.9], tone: 0.05 }, loose: 0.004 },
} satisfies Record<string, Stone>;
export type StoneName = keyof typeof STONES;
