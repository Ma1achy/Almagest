import type { Lines } from '../../../core/physics/light/emission/lines';

// source: arXiv:2311.05700 table 1 (Rousselot et al. 2024), erg/s that one CO+ ion sends at 1 au in each band of A-X, upper level down the page and lower across; 1e-16 of them here
const BANDS = [
  [8.4, 18.7, 18.1, 9.99, 3.45, .763],
  [76.8, 84.1, 21.9, .071, 7.63, 7.87],
  [136, 53.8, .928, 22.5, 10.3, .0294],
  [170, 9.24, 30.7, 19, .549, 8.79],
  [104, 1.97, 29.6, .223, 9.53, 2.8],
  [51.2, 12.1, 10.4, 4.14, 5.21, .416],
] as const;
// source: Huber & Herzberg 1979, cm^-1, terms of A and X; they give the (3,0) and (2,0) bands at .4011 and .4264 um, where arXiv:2507.21707 measures them
const UPPER = { from: 20733.3, per: 1562.06, less: 13.532 }, LOWER = { per: 2214.24, less: 15.164 };
const at = ({ per, less }: { readonly per: number; readonly less: number }, v: number) => per * (v + .5) - less * (v + .5) ** 2;
const ERG_J = 1e-7;

export const CARBON_MONOXIDE_ION: Lines = BANDS.flatMap((row, upper) => row.map((sent, lower) => [1e4 / (UPPER.from + at(UPPER, upper) - at(LOWER, lower)), sent * 1e-16 * ERG_J] as const));
// source: arXiv:2507.21707 section 3.2.3 after Lutz et al. 1993, its (0-8-0) band alone; arXiv:1901.00657 has 1.35e-14 after the same; the other bands, from .55 to .75 um, are left out
export const WATER_ION: Lines = [[.6199, 2.1e-14 * ERG_J]];

export interface Radical { readonly lines: Lines; readonly watts: number; readonly perWater: number; readonly bornM: number; readonly livesM: number }
// source: arXiv:2507.21707 table 2 after A'Hearn et al. 1995 and Schleicher 2010: how far out a radical is set free and how far it lives at 1 au, going out at 1 km/s, and the light of one; its table 1 at .93 au for how many there are to OH, and 1.36 waters to an OH
export const OUT_MS = 1000;
export const RADICALS: readonly Radical[] = [
  { lines: [[.5165, 1]], watts: 4.5e-13 * ERG_J, perWater: 2.57e26 / 3.77e28 / 1.36, bornM: 2.2e7, livesM: 6.6e7 },
  { lines: [[.3883, 1]], watts: 2.62e-13 * ERG_J, perWater: 1.61e26 / 3.77e28 / 1.36, bornM: 1.3e7, livesM: 2.1e8 },
  { lines: [[.405, 1]], watts: 1e-12 * ERG_J, perWater: .42e26 / 3.77e28 / 1.36, bornM: 2.8e6, livesM: 2.7e7 },
];
