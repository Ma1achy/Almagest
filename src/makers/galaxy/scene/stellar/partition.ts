import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../types';
import { f16BitsToF32 } from '../../presets/procedural/half';
import { catalogueShare, measuredPowerKpc2, ownedByCatalogue, proceduralShare } from './solar-neighbourhood';

type LocalStar = { index: number; lum1e6LsunR: number; powerKpc2?: number };

/** Refinements (including binaries) redistribute the bright tail. Normalise
 * the active LF once before testing detectability. Never mutate the octree's
 * cached fades, even when rendering another filter or a linear diagnostic.
 * The renderer calls this every frame: it reuses its output and keeps each
 * slot's softplus while that slot's log amplitude is unchanged. */
export class PopulationWeights {
  private out = new Float32Array(0);
  private amp = new Float32Array(0);
  private lum = new Float64Array(0);

  // Only the renderer opts into residency. Its base catalogue is immutable
  // for the lifetime of the GPU allocation. Fold the constant prefix once
  // in the original order, before adding the moving cells.
  private resident?: { base: Float32Array; total: number; local: LocalStar[]; kpcPerUnit?: number };

  setResident(base: Float32Array, kpcPerUnit?: number) {
    if (this.resident?.base === base && this.resident.kpcPerUnit === kpcPerUnit) return;
    const words = new Uint32Array(base.buffer, base.byteOffset, base.length);
    const local: LocalStar[] = [];
    let total = 0;
    for (let i = 0; i < base.length; i += stride) {
      const visualScale = -base[i + Word.dust_or_neb]!;
      const a = base[i + Word.log_amp]!, index = i / stride;
      const lum1e6LsunR = a <= -22 ? 0 : a > 20 ? a : Math.log1p(Math.exp(a));
      if (visualScale > 0) {
        const age = f16BitsToF32(words[i + Word.spec01]! & 65535);
        const extinctionMag = f16BitsToF32(words[i + Word.spec23]! & 65535);
        const sun = i + Word.quat;
        const distance = Math.hypot(base[i]! - base[sun]!, base[i+1]! - base[sun+1]!, base[i+2]! - base[sun+2]!);
        const powerKpc2 = measuredPowerKpc2(visualScale, age, extinctionMag, distance * (kpcPerUnit ?? 1));
        local.push({ index, lum1e6LsunR, powerKpc2 });
      } else if (kpcPerUnit && ownedByCatalogue(base[i]!, base[i+1]!, base[i+2]!, lum1e6LsunR, kpcPerUnit)) {
        local.push({ index, lum1e6LsunR });
      } else total += lum1e6LsunR;
    }
    this.resident = { base, total, local, kpcPerUnit };
  }

  /** The weights of slots [0, end + members) (as far as `fades` reaches), a view valid until the next call. */
  compute(budget: number, base: Float32Array, dynamic: Float32Array,
    fades: Float32Array, first: number, end: number, members = 0, eye?: readonly number[]): Float32Array {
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
    const cached = this.resident?.base === base && end >= split ? this.resident : undefined;
    if (!cached) weights.fill(1, first, split);
    const start = cached ? split : first;
    let total = cached?.total ?? 0, measured = 0;
    if (cached) {
      const scale = cached.kpcPerUnit;
      for (const { index, lum1e6LsunR, powerKpc2 } of cached.local) {
        let share = 1;
        if (scale && eye) {
          const i = index * stride, height = base[i+2]! - eye[2]!;
          const distanceKpc = Math.hypot(base[i]! - eye[0]!, base[i+1]! - eye[1]!, height) * scale;
          share = powerKpc2 === undefined ? proceduralShare(distanceKpc, height * scale, lum1e6LsunR)
            : catalogueShare(distanceKpc, height * scale, powerKpc2);
        }
        weights[first + index] = share;
        if (powerKpc2 === undefined) total += share * lum1e6LsunR;
        else measured += share * lum1e6LsunR;
      }
    }
    const amp = this.amp, lums = this.lum;
    for (let i = start; i < end; i++) {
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
    for (let i = start; i < end; i++) {
      if (i < split && base[(i-first)*stride + Word.dust_or_neb]! < 0) continue;
      weights[i] = weights[i]! * scale;
    }
    if (cached) {
      let at = first;
      for (const { index, powerKpc2 } of cached.local) {
        if (at < first + index) weights.fill(scale, at, first + index);
        if (powerKpc2 === undefined) weights[first + index]! *= scale;
        at = first + index + 1;
      }
      weights.fill(scale, at, split);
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
