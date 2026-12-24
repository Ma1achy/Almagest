/**
 * The trees, one record each. Sizes, crowns and leaves are common field-guide figures from memory (living-ground/species.ts, cloud/living-places adea8756b, which has
 * twenty more to bring over); how they grow is in grow.ts.
 */
import type { Species } from './grow';
import { sat, smooth } from './kit';

const dome = (t: number) => Math.sqrt(sat(1 - ((t - 0.38) / 0.64) ** 2)) * smooth(-0.12, 0.1, t);
export const SPECIES = {
  oak: { name: 'oak', latin: 'Quercus robur', form: 'crown', H: 21, D: 1.05, R: 10, base: 0.17, profile: dome, limbs: 11, angle: [1.25, 0.45], reach: 0.62, lead: 0.12, crook: 0.62, clumps: 95, clump: 0.21, marks: 10500, up: 0.25, sag: 0.35, lai: 7.5, tip: 0.003, hollow: 0.3, folds: 0.03, roots: 7, flare: 1.55,
    leaf: { shape: 'lobed', L: 0.115, W: 0.064, lobes: 4, deep: 0.5, fold: 0.28, curl: 0.5, wave: 0.1, stalk: 0.05 }, shoot: { len: 0.34, r: 0.0022, side: 4, angle: 0.85, part: 0.5, set: 'spiral', gap: 0.024, lean: 1.05, level: 0.62, crook: 0.22, taper: 0, bare: 0.2 }, pigment: { chl: 46, car: 11, ant: 1, brown: 0.02 }, red: 0.12, gloss: 0.42,
    bark: { deep: 1, moss: 0.32 }, niche: { T: 10, dT: 6, wet: 0.55, dw: 0.28, shade: 0.35 } },
} satisfies Record<string, Species>;
export type SpeciesId = keyof typeof SPECIES;

/** How well a place suits, 0 to 1, from its year: mean warmth, and rain against what that warmth would dry up (De Martonne's index over 60). */
export function suits(niche: Species['niche'], year: readonly { kelvin: number; rainMm: number }[]): number {
  const T = year.reduce((a, m) => a + m.kelvin, 0) / year.length - 273.15, rain = year.reduce((a, m) => a + m.rainMm, 0) / year.length * 365;
  if (T < -9) return 0;
  const wet = sat(rain / (T + 10) / 60);
  return Math.exp(-(((T - niche.T) / niche.dT) ** 2) - ((wet - niche.wet) / niche.dw) ** 2);
}
