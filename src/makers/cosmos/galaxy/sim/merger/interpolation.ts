import { MERGER_DEFAULT_MTIME, MERGER_MAX_MTIME } from './settings';
import { type CachedMergerSim } from './records';
import { clamp } from './dynamics/gravity';

export function hermiteWeights(
  k: number, t: number, tau: ArrayLike<number>, n: number,
  idx: Int32Array, w: Float64Array, dw?: Float64Array,
): void {
  const km = Math.max(k - 1, 0);
  const k1 = Math.min(k + 1, n - 1);
  const k2 = Math.min(k + 2, n - 1);
  idx[0] = km; idx[1] = k; idx[2] = k1; idx[3] = k2;
  const d = tau[k1]! - tau[k]!;
  const dl = tau[k1]! - tau[km]!;
  const dr = tau[k2]! - tau[k]!;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const a = dl > 0 ? d / dl : 0;
  const b = dr > 0 ? d / dr : 0;
  w[0] = -h10 * a;
  w[1] = h00 - h11 * b;
  w[2] = h01 + h10 * a;
  w[3] = h11 * b;
  if (dw) {
    const inv = d > 0 ? 1 / d : 0;
    const g00 = 6 * t2 - 6 * t;
    const g10 = 3 * t2 - 4 * t + 1;
    const g01 = -g00;
    const g11 = 3 * t2 - 2 * t;
    dw[0] = -g10 * a * inv;
    dw[1] = (g00 - g11 * b) * inv;
    dw[2] = (g01 + g10 * a) * inv;
    dw[3] = g11 * b * inv;
  }
}

export function timelineSample(sim: CachedMergerSim, mTime: number) {
  const n1 = sim.nSnapsChosen;
  const n2 = sim.nSnapsFuture;
  const nSnaps = n1 + n2;
  let u = n1 - 1;
  if (mTime < MERGER_DEFAULT_MTIME - 1e-3 && n1 > 1) {
    u = clamp(mTime / MERGER_DEFAULT_MTIME, 0.0, 1.0) * (n1 - 1);
  } else if (mTime > MERGER_DEFAULT_MTIME + 1e-3 && n2 > 0) {
    u = n1 - 1 + clamp((mTime - MERGER_DEFAULT_MTIME) / (MERGER_MAX_MTIME - MERGER_DEFAULT_MTIME), 0.0, 1.0) * n2;
  }
  u = Math.min(u, nSnaps - 1);
  const s0 = Math.min(Math.floor(u), nSnaps - 1);
  const s1 = Math.min(s0 + 1, nSnaps - 1);
  const alpha = u - s0;
  const idx = new Int32Array(4);
  const wt = new Float64Array(4);
  hermiteWeights(s0, alpha, sim.snapSteps, nSnaps, idx, wt);
  return { n1, s0, s1, alpha, idx, wt };
}

export function blendCores(sim: CachedMergerSim, idx: Int32Array, wt: Float64Array): number[] {
  const raw = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < 4; j++) {
    const k = sim.snapSteps[idx[j]!]! * 6;
    for (let a = 0; a < 6; a++) raw[a] = raw[a]! + wt[j]! * sim.coreTrack[k + a]!;
  }
  return raw;
}
