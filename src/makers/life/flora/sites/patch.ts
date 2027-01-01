import type { Want } from '../herbs/index';
import { noise, smooth } from '../kit';

const LUMPS = 0.1, SAMPLES = 4096;
const uneven = (patchM: number, q: number, xM: number, yM: number, seed: number): number =>
  noise(xM / patchM + q * 7.7, yM / patchM, q * 1.3, seed + 5) + 0.5 * noise(xM / patchM * 3.1, yM / patchM * 3.1 + q, q, seed + 6);
let sorted: Float64Array | undefined;
// source: OURS, the rank of the same unevenness among many places far apart, so that each share of the ground comes alike often
function rankOf(value: number): number {
  sorted ??= Float64Array.from({ length: SAMPLES }, (_, i) => uneven(1, 0, 17.31 * (i % 64) + 0.37 * i, 13.77 * Math.floor(i / 64) + 0.61 * i, 0)).sort();
  let least = 0, most = SAMPLES;
  while (least < most) { const middle = least + most >> 1; if (sorted[middle]! < value) least = middle + 1; else most = middle; }
  return least / SAMPLES;
}
export function patchShare({ patch, plots }: Want, q: number, xM: number, yM: number, seed: number): number {
  const value = uneven(patch, q, xM, yM, seed);
  if (!plots) return LUMPS + (1 - LUMPS) * smooth(-0.25, 0.4, value);
  const at = rankOf(value) * (plots.length - 1), i = Math.min(plots.length - 2, Math.floor(at));
  return plots[i]! + (at - i) * (plots[i + 1]! - plots[i]!);
}
const USUAL_MEAN = 0.55;
export const patchMean = ({ plots }: Want): number => plots ? plots.reduce((sum, share) => sum + share, 0) / plots.length : USUAL_MEAN;
