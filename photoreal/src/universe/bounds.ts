// The most light a galaxy can have, by halo mass and redshift, so that a search can
// pass over whole tiles. Largest of 160 records in each box (tools/objects/universe/bounds.ts),
// with a margin; tests/unit/universe.test.ts looks for any it would have missed.
import table from './bounds.json';
import { NB } from '../photometric/census/starlight';

export const MASS_FROM = 9.2, MASS_STEP = 0.2, MASSES = 32;
export const SHIFTS = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 11, 15, 20] as const;
/** Added to the largest found, dex. */
const MARGIN = 0.12;
const n = SHIFTS.length, T = Float64Array.from(table as number[], v => 10 ** (v / 100 + MARGIN));
// never less than what a lighter halo can do
for (let q = 0; q < 2 && T.length; q++) for (let i = 1; i < MASSES; i++) for (let j = 0; j < n * NB; j++) { const o = (q * MASSES + i) * n * NB + j; T[o] = Math.max(T[o]!, T[o - n * NB]!); }

/** Most light in each band. `fell`: table for galaxies that fall in, by their mass then. */
export function mostLight(logM: number, z: number, fell: boolean, out: Float64Array) {
  const i = Math.max(0, Math.min(MASSES - 1, Math.floor((logM - MASS_FROM) / MASS_STEP + 1e-6)));
  let j = 0;
  while (j < n - 2 && SHIFTS[j + 1]! < z) j++;
  const o = ((fell ? MASSES : 0) + i) * n * NB + j * NB;
  // the larger of both ends in time
  for (let b = 0; b < NB; b++) out[b] = Math.max(T[o + b]!, T[o + NB + b]!);
}
