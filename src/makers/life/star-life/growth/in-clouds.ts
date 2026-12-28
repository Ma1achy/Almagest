import { ASTROPHAGE_CELL, cellMassKg } from '../constants';

// source: Fenghour, Wakeham and Vesovic 1998, J. Phys. Chem. Ref. Data 27:31: carbon dioxide at 370 K and low pressure
const CARBON_DIOXIDE_PA_S = 1.82e-5;
export const ASTROPHAGE_IN_CLOUDS = {
  credit: 'Astrophage is Andy Weir\'s, Project Hail Mary; the plasma variant is the owner\'s',
  acrossM: 2 * ASTROPHAGE_CELL.radiusM,
  densityKgM3: (fullness: number): number => cellMassKg(fullness) / (4 / 3 * Math.PI * ASTROPHAGE_CELL.radiusM ** 3),
  // source: Stokes 1851: 2 a^2 rho g / (9 mu)
  fallsMps(fullness: number, pullMps2: number): number { return 2 * ASTROPHAGE_CELL.radiusM ** 2 * this.densityKgM3(fullness) * pullMps2 / (9 * CARBON_DIOXIDE_PA_S); },
} as const;
