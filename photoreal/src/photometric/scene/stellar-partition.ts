import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../types';

/** Refinements (including binaries) redistribute the bright tail. Normalise
 * the active LF once before testing detectability. Never mutate the octree's
 * cached fades, even when rendering another filter or a linear diagnostic. */
export function populationWeights(
  budget: number, base: Float32Array, dynamic: Float32Array,
  fades: Float32Array, first: number, end: number, members = 0,
): Float32Array {
  const weights = fades.slice(0, end + members);
  const split = first + base.length / stride;
  weights.fill(1, first, split);
  let total = 0, measured = 0;
  for (let i = first; i < end; i++) {
    const logAmp = i < split ? base[(i-first)*stride + Word.log_amp]!
      : dynamic[(i-split)*stride + Word.log_amp]!;
    if (logAmp <= -22) continue;
    const lum = logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp));
    if (i < split && base[(i-first)*stride + Word.dust_or_neb]! < 0) measured += lum;
    else total += weights[i]! * lum;
  }
  const scale = total > 0 ? Math.max(0, budget - measured) / total : 0;
  for (let i = first; i < end; i++) {
    if (i < split && base[(i-first)*stride + Word.dust_or_neb]! < 0) continue;
    weights[i] = weights[i]! * scale;
  }
  return weights;
}
