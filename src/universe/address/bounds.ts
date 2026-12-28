import * as det from '../../core/math/det';
import table from './bounds.json';
import { BAND_COUNT } from '../census/starlight';

export const MASS_FROM = 9.2, MASS_STEP = 0.2, MASSES = 32;
export const SHIFTS = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 11, 15, 20] as const;
const MARGIN_DEX = 0.12;
const n = SHIFTS.length, T = Float64Array.from(table as number[], v => det.pow10(v / 100 + MARGIN_DEX));
for (let q = 0; q < 2 && T.length; q++) for (let i = 1; i < MASSES; i++) for (let j = 0; j < n * BAND_COUNT; j++) { const o = (q * MASSES + i) * n * BAND_COUNT + j; T[o] = Math.max(T[o]!, T[o - n * BAND_COUNT]!); }

export function mostLight(logM: number, z: number, fell: boolean, out: Float64Array) {
  const i = Math.max(0, Math.min(MASSES - 1, Math.floor((logM - MASS_FROM) / MASS_STEP + 1e-6)));
  let j = 0;
  while (j < n - 2 && SHIFTS[j + 1]! < z) j++;
  const o = ((fell ? MASSES : 0) + i) * n * BAND_COUNT + j * BAND_COUNT;
  for (let b = 0; b < BAND_COUNT; b++) out[b] = Math.max(T[o + b]!, T[o + BAND_COUNT + b]!);
}
