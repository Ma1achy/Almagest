import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../types';

/** Refinements (including binaries) redistribute the bright tail. Normalise
 * the active LF once before testing detectability. Never mutate the octree's
 * cached fades, even when rendering another filter or a linear diagnostic.
 * The renderer calls this every frame: it reuses its output and keeps each
 * slot's softplus while that slot's log amplitude is unchanged. */
export class PopulationWeights {
  private out = new Float32Array(0);
  private amp = new Float32Array(0);
  private lum = new Float64Array(0);

  /** The weights of slots [0, end + members) (as far as `fades` reaches), a view valid until the next call. */
  compute(budget: number, base: Float32Array, dynamic: Float32Array,
    fades: Float32Array, first: number, end: number, members = 0): Float32Array {
    const n = Math.min(end + members, fades.length);
    if (this.out.length < n) {
      const size = Math.max(n, 2 * this.out.length);
      this.out = new Float32Array(size);
      this.amp = new Float32Array(size).fill(NaN);
      this.lum = new Float64Array(size);
    }
    const weights = this.out.subarray(0, n);
    weights.set(fades.subarray(0, n));
    const split = first + base.length / stride;
    weights.fill(1, first, split);
    let total = 0, measured = 0;
    const amp = this.amp, lums = this.lum;
    for (let i = first; i < end; i++) {
      const logAmp = i < split ? base[(i-first)*stride + Word.log_amp]!
        : dynamic[(i-split)*stride + Word.log_amp]!;
      if (logAmp <= -22) continue;
      let lum = lums[i]!;
      if (amp[i] !== logAmp) {
        lum = lums[i] = logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp));
        amp[i] = logAmp;
      }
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
}

export function populationWeights(
  budget: number, base: Float32Array, dynamic: Float32Array,
  fades: Float32Array, first: number, end: number, members = 0,
): Float32Array {
  return new PopulationWeights().compute(budget, base, dynamic, fades, first, end, members);
}
