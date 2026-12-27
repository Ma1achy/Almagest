/**
 * What the galaxy's light becomes when its spectrum slides by a frequency ratio: near a hole, in fast flight, in a warp bubble. The far sky is kept in three bands, not as spectra. So for each colour
 * the mix that has it is taken, stars of one age from the youngest to the oldest and then the oldest behind more and more dust, and slid by the engine's own band tables (spectra.ts, compileBandLut)
 * at the redshift 1 / g - 1. Exact for a galaxy that is such a mix. The old study marched each ray in the wavelengths that slide into the eye; the store cannot. Not in it: the dust's own glow, which comes in past g = 6 or so.
 */
import { attenuationKLambda, compileBandLut, resolveBandWavelengthsUm, bandRedshift } from '../../../../makers/galaxy/spectrum/spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, LUT_FLUX } from '../../../../makers/galaxy/spectrum/band-table';
import type { ObsState } from '../../../../makers/galaxy/types';

export const SLIDE_COLOURS = 64, SLIDE_STEPS = 49, SLIDE_MOST = 6;
/** Grid of metals: the Sun's. */
const METALS = 3;
export interface Slide { /** For the shader: colour range, then SLIDE_STEPS rows of SLIDE_COLOURS. */ rows: Float32Array<ArrayBuffer>; /** The band tables at each step of g, their flux scale taken out. */ tables: Float32Array[] }
/** The frequency ratio of step k. */
export const slideAt = (k: number) => 2 ** (2 * SLIDE_MOST * k / (SLIDE_STEPS - 1) - SLIDE_MOST);

export function slideOf(obs: ObsState): Slide {
  const z0 = bandRedshift(obs), tables = Array.from({ length: SLIDE_STEPS }, (_, k) => {
    const z = (1 + z0) / slideAt(k) - 1, { lut } = compileBandLut({ ...obs, showAtRest: false, redshiftZ: z }), scale = lut[LUT_FLUX]!;
    return lut.map((v, i) => i < 4 * BAND_LUT_HEADER_VEC4S || i % 4 === 3 ? v : v / scale);
  });
  const mid = (SLIDE_STEPS - 1) / 2, um = resolveBandWavelengthsUm(obs).map(l => l / (1 + z0)), star = (k: number, age: number, c: number) => Math.max(tables[k]![4 * (BAND_LUT_HEADER_VEC4S + METALS * BAND_LUT_N_AGE + age) + c]!, 1e-30);
  // Every mix, bluest first: its colour, and for each step and band the logarithm of what is left.
  const dust = Array.from({ length: 17 }, (_, i) => .5 * i), mixes = [...Array.from({ length: BAND_LUT_N_AGE }, (_, a) => [a, 0] as const), ...dust.slice(1).map(a => [BAND_LUT_N_AGE - 1, a] as const)].map(([age, av]) => {
    const light = (k: number, c: number) => Math.log(star(k, age, c)) - av / 1.086 * attenuationKLambda(Math.max(um[c]! * slideAt(k), .09));
    return { x: light(mid, 0) - light(mid, 2), rise: Array.from({ length: SLIDE_STEPS }, (_, k) => [0, 1, 2].map(c => light(k, c) - light(mid, c))) };
  }).sort((a, b) => a.x - b.x);
  const lo = mixes[0]!.x, wide = Math.max(mixes[mixes.length - 1]!.x - lo, 1e-3), rows = new Float32Array(4 * (1 + SLIDE_STEPS * SLIDE_COLOURS)); rows.set([lo, wide]);
  for (let i = 0; i < SLIDE_COLOURS; i++) {
    const x = lo + wide * i / (SLIDE_COLOURS - 1); let j = 0; while (j < mixes.length - 2 && mixes[j + 1]!.x < x) j++;
    const a = mixes[j]!, b = mixes[j + 1]!, f = Math.min(Math.max((x - a.x) / Math.max(b.x - a.x, 1e-9), 0), 1);
    for (let k = 0; k < SLIDE_STEPS; k++) for (let c = 0; c < 3; c++) rows[4 * (1 + k * SLIDE_COLOURS + i) + c] = a.rise[k]![c]! * (1 - f) + b.rise[k]![c]! * f;
  }
  return { rows, tables };
}
/** The twin of `slid` in engine/light/lens/view/project.wgsl. */
export function slid(s: Slide, l: readonly number[], g: number): number[] {
  const r = s.rows, c = Math.min(Math.max((Math.log(Math.max(l[0]!, 1e-30) / Math.max(l[2]!, 1e-30)) - r[0]!) / r[1]!, 0), 1) * (SLIDE_COLOURS - 1), k = Math.min(Math.max((Math.log2(Math.max(g, 1e-6)) + SLIDE_MOST) / (2 * SLIDE_MOST), 0), 1) * (SLIDE_STEPS - 1);
  const i = Math.min(Math.floor(c), SLIDE_COLOURS - 2), j = Math.min(Math.floor(k), SLIDE_STEPS - 2), at = (a: number, b: number, q: number) => r[4 * (1 + b * SLIDE_COLOURS + a) + q]!, f = c - i, h = k - j;
  return l.map((v, q) => v * Math.exp((at(i, j, q) * (1 - f) + at(i + 1, j, q) * f) * (1 - h) + (at(i, j + 1, q) * (1 - f) + at(i + 1, j + 1, q) * f) * h));
}
