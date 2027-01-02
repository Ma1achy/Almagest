import * as det from '../../../../../core/math/det';
import { avogadroPerMol, stefanWm2K4 } from '../../../../../core/physics/constants';

export type Colour = readonly [red: number, green: number, blue: number];

// source: Dalgarno & Williams 1962 ApJ 136, 690, Rayleigh cross section of H2, 8.14e-45 / λ⁴ cm² with λ in cm, at 650, 550 and 450 nm, in m².
const RAYLEIGH_M2: Colour = [4.56e-32, 8.9e-32, 1.99e-31];
// source: Karkoschka 1994 Icarus 111, 174, absorption of methane per km-amagat near 650, 550 and 450 nm, rounded from memory.
const METHANE_PER_KM_AMAGAT: Colour = [0.3, 0.1, 0.01];
const METHANE_MOLE = 2e-3, AMAGAT_PER_M3 = 2.687e25;

export function gasPerM(densityKgM3: number, molarKg: number, methaneMole: number): { readonly scattered: Colour; readonly taken: Colour } {
  const perM3 = densityKgM3 / (molarKg / avogadroPerMol), amagat = perM3 / AMAGAT_PER_M3;
  const of = (values: Colour, scale: number): Colour => [values[0] * scale, values[1] * scale, values[2] * scale];
  return { scattered: of(RAYLEIGH_M2, perM3), taken: of(METHANE_PER_KM_AMAGAT, amagat * methaneMole / 1000) };
}
// source: a cloud of water or ammonia grains throws light forward with g about 0.85 (Hansen & Travis 1974).
const FORWARD = 0.85;

export interface Above { readonly bar: number; readonly cloudDepth: number; readonly gravityMS2: number; readonly molarKg: number }

export function gasColumn({ bar, gravityMS2, molarKg }: Omit<Above, 'cloudDepth'>): number {
  return bar * 1e5 / (molarKg / avogadroPerMol * gravityMS2);
}

export function lightThrough(above: Above, starHeightSine: number): Colour {
  if (!(starHeightSine > 0)) return [0, 0, 0];
  const column = gasColumn(above), slant = 1 / Math.max(starHeightSine, 0.05);
  const band = (k: 0 | 1 | 2) => {
    const rayleigh = RAYLEIGH_M2[k]! * column;
    const absorbed = METHANE_PER_KM_AMAGAT[k]! * column * METHANE_MOLE / AMAGAT_PER_M3 / 1000 * slant;
    const scattered = (rayleigh + above.cloudDepth * (1 - FORWARD)) * slant;
    // source: two stream transmission after Schuster 1905, exp(-sqrt(3 a (a + s))) / (1 + 3 s / 4).
    return det.exp(-Math.sqrt(3 * absorbed * (absorbed + scattered))) / (1 + 0.75 * scattered);
  };
  return [band(0), band(1), band(2)];
}

export const glowWm2 = (warmthK: number) => stefanWm2K4 * det.whole(warmthK, 4);

// source: Koschmieder 1924, the farthest a dark thing is seen is 3.912 / extinction.
export const sightM = (extinctionPerM: number) => 3.912 / Math.max(extinctionPerM, 1e-9);

export const rayleighPerM = (densityKgM3: number, molarKg: number) => RAYLEIGH_M2[1] * densityKgM3 / (molarKg / avogadroPerMol);
