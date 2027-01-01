// source: ESTIMATE, Larson's law recalled (1 km/s at 1 pc); turbulence.ts
import * as det from '../../../../../../core/math/det';
import { fft3 } from '../../dust/field';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../../universe/stream/names';
import { G } from '../../../../../../core/physics/dynamics/units';
import { C_II } from './front';
import { atOnce } from '../../../slices';

export const STIR_N = 64;
export const STIR_CYCLES = 3;
export const LARSON_KMS = 1;
const LARSON = LARSON_KMS * 1e5;
// source: ESTIMATE, largest eddies fraction of cavity
export const STIR_SCALE = 0.4;
export const stirLength = (meanRPc: number) => STIR_SCALE * meanRPc;
export const stirPush = (L: number) => Math.min(LARSON / C_II * det.pow(L, 1.5), STIR_MAX * L);
export const STIR_MAX = 0.08;
export const stirFine = (L: number) => Math.min(det.pow(8, -1.5) * LARSON / C_II * det.pow(L, 1.5), STIR_MAX * L / 8);
/**
 * Eddies from their causes, in place of a push that is the same share of every region. An eddy of size L turns at s(L) =
 * eddy L^0.5: the speed that holds a cloud together at the column its outside pressure makes (gather.ts; Larson's 1 km/s
 * at 1 pc for gas without a cloud). The front crosses it in L / v, and a front into gas n0 with ionised gas nII behind it
 * goes at v = cII sqrt(nII / n0), at most cII (equal pressures, Spitzer 1978 [D]). So it is moved by s L / v: dense walls,
 * which the front crosses slowly, are torn and thin sides stay smooth. No longer than the region is old, and no further
 * than L / 4 [D: a wave of length L holds eddies L / 2 across, and gas turning in such a disc is moved by its radius, rms].
 * Pushes this large are followed along the flow in small steps (stirFlows), so they never fold.
 */
export const EDDY_MOST = 0.25;
export function eddyStrain(L: number, eddy: number, ageMyr: number, n0: number, nII: number) {
  const s = eddy / Math.sqrt(L);
  return Math.min(s * L / (C_II / 1e5) * Math.sqrt(Math.max(n0 / Math.max(nII, 1e-6), 1)), s * KMS_MYR * ageMyr, EDDY_MOST);
}
export const EDDY_NEAR = [4, 6] as const;
export const KMS_MYR = 1.0227;
// source: Derived from gather.ts, σ²/R = 2πGΣ/5.
export const boundEddy = (column: number) => Math.sqrt(3 * 2 * Math.PI * G * 1000 * column / 5);
export const stirFlow = (tile: Float32Array, n = STIR_N): Float32Array => atOnce(stirFlowSteps(tile, n));
export function* stirFlowSteps(tile: Float32Array, n = STIR_N): Generator<void, Float32Array> {
  const N = det.whole(n, 3), m = n - 1, at = new Float64Array(3 * N), v = new Float64Array(3), step = 0.03125, cells = n / STIR_CYCLES;
  const read = (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
    v[0] = v[1] = v[2] = 0;
    for (let q = 0; q < 8; q++) {
      const w = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c), o = 4 * (((i + (q & 1)) & m) + n * (((j + (q >> 1 & 1)) & m) + n * ((k + (q >> 2)) & m)));
      v[0]! += w * tile[o]!; v[1]! += w * tile[o + 1]!; v[2]! += w * tile[o + 2]!;
    }
  };
  for (let done = 0; done < EDDY_MOST - 1e-9; done += step) for (let i = 0; i < N; i++) {
      if (!(i & 8191)) yield;
      const x = i % n, y = Math.floor(i / n) % n, z = Math.floor(i / n / n), o = 3 * i;
      read(x + at[o]!, y + at[o + 1]!, z + at[o + 2]!);
      const h = 0.5 * step * cells;
      read(x + at[o]! + h * v[0]!, y + at[o + 1]! + h * v[1]!, z + at[o + 2]! + h * v[2]!);
      for (let c = 0; c < 3; c++) at[o + c]! += 2 * h * v[c]!;
    }
  return Float32Array.from(at, x => x / cells);
}
export const clumpSigma = (L: number, b = 0.4) => Math.sqrt(det.log1p(det.whole((b * LARSON / C_II * Math.sqrt(L)), 2)));

export const stirTile = (stretch: number, n = STIR_N): Float32Array => atOnce(stirTileSteps(stretch, n));
export function* stirTileSteps(stretch: number, n = STIR_N): Generator<void, Float32Array> {
  const N = det.whole(n, 3), out = new Float32Array(4 * N);
  const wave = (i: number) => i <= n / 2 ? i : i - n;
  const noise: { re: Float64Array; im: Float64Array }[] = [];
  for (let c = 0; c < 4; c++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      if (!(i & 16383)) yield;
      re[i] = Math.sqrt(-2 * det.log(1 - randF32(0x57112, STREAM_PHOTO_DUST, i, 2 * c))) * det.cos(2 * Math.PI * randF32(0x57112, STREAM_PHOTO_DUST, i, 2 * c + 1));
    }
    fft3(re, im, n, false);
    yield;
    noise.push({ re, im });
  }
  const spec = [0, 1, 2, 3].map(() => ({ re: new Float64Array(N), im: new Float64Array(N) }));
  for (let i = 0; i < N; i++) {
    if (!(i & 16383)) yield;
    const k = [wave(i % n), wave(Math.floor(i / n) % n), wave(Math.floor(i / n / n))];
    const k2 = det.whole(k[0]!, 2) + det.whole(k[1]!, 2) + det.whole(k[2]!, 2);
    if (k2 < (STIR_CYCLES * STIR_CYCLES) || k2 > det.whole((n / 4), 2)) continue;
    const e2 = k2 + (stretch * stretch - 1) * det.whole(k[0]!, 2);
    const a = det.pow(e2, (-6 / 4)) / Math.sqrt(k2), b = det.pow(e2, (-11 / 12));
    for (let c = 0; c < 3; c++) {
      const p = (c + 1) % 3, q = (c + 2) % 3;
      spec[c]!.re[i] = -a * (k[p]! * noise[q]!.im[i]! - k[q]! * noise[p]!.im[i]!);
      spec[c]!.im[i] = a * (k[p]! * noise[q]!.re[i]! - k[q]! * noise[p]!.re[i]!);
    }
    spec[3]!.re[i] = b * noise[3]!.re[i]!; spec[3]!.im[i] = b * noise[3]!.im[i]!;
  }
  let push = 0;
  for (const [c, s] of spec.entries()) {
    fft3(s.re, s.im, n, true);
    yield;
    let v = 0;
    for (let i = 0; i < N; i++) v += det.whole(s.re[i]!, 2) / N;
    if (c < 3) push += v; else for (let i = 0; i < N; i++) out[4 * i + 3] = s.re[i]! / Math.sqrt(v);
  }
  for (let c = 0; c < 3; c++) for (let i = 0; i < N; i++) out[4 * i + c] = spec[c]!.re[i]! / Math.sqrt(push);
  return out;
}

export function readTile(tile: Float32Array, u: readonly number[], n = STIR_N): [number, number, number, number] {
  const out: [number, number, number, number] = [0, 0, 0, 0], m = n - 1;
  const x = u[0]! * n - 0.5, y = u[1]! * n - 0.5, z = u[2]! * n - 0.5;
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
  for (let q = 0; q < 8; q++) {
    const w = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c);
    const o = 4 * (((i + (q & 1)) & m) + n * (((j + ((q >> 1) & 1)) & m) + n * ((k + (q >> 2)) & m)));
    for (let h = 0; h < 4; h++) out[h]! += w * tile[o + h]!;
  }
  return out;
}
