/** Who grows where nobody chose a company of trees. */
import type { Species } from './growth/grow';
import { sat } from './kit';
import { TREES } from './trees/all';

export const SPECIES = { oak: TREES.oak! } satisfies Record<string, Species>;
export type SpeciesId = keyof typeof SPECIES;

/** How well a place suits, 0 to 1, from its year: mean warmth, and rain against what that warmth would dry up (De Martonne's index over 60). */
export function suits(niche: Species['niche'], year: readonly { kelvin: number; rainMm: number }[]): number {
  const T = year.reduce((a, m) => a + m.kelvin, 0) / year.length - 273.15, rain = year.reduce((a, m) => a + m.rainMm, 0) / year.length * 365;
  if (T < -9) return 0;
  const wet = sat(rain / (T + 10) / 60);
  return Math.exp(-(((T - niche.T) / niche.dT) ** 2) - ((wet - niche.wet) / niche.dw) ** 2);
}
