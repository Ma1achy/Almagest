import * as det from '../../../core/math/det';
import type { Species } from './growth/grow';
import { sat } from './kit';
import { TREES } from './trees/all';

export const SPECIES = { oak: TREES.oak! } satisfies Record<string, Species>;
export type SpeciesId = keyof typeof SPECIES;

// source: De Martonne aridity index (0 to 1)
export function suits(niche: Species['niche'], year: readonly { kelvin: number; rainMm: number }[]): number {
  const T = year.reduce((a, m) => a + m.kelvin, 0) / year.length - 273.15, rain = year.reduce((a, m) => a + m.rainMm, 0) / year.length * 365;
  if (T < -9) return 0;
  const wet = sat(rain / (T + 10) / 60);
  return det.exp(-(det.whole(((T - niche.T) / niche.dT), 2)) - det.whole(((wet - niche.wet) / niche.dw), 2));
}
