/**
 * How turbulence frays the front. A periodic 64^3 tile holds the displacement
 * of the ionised gas (xyz, unit rms per component, divergence-free, so it moves
 * gas without making or losing any) and a clumping field (w, unit variance).
 *
 * Size of the push [D]: turbulence of speed s(L) = 1.0 km/s (L / pc)^0.5 (Larson's
 * law, recalled) works on an eddy for one sound crossing L / cII before the flow
 * carries it off, so it moves gas by s(L) L / cII. At L = 1.5 pc that is 0.16 pc.
 * Stretch along the field: turbulence.ts fieldStretch at the scene's Alfven
 * Mach number (1.33 at 1.5).
 */
import { fft3 } from '../dust/field';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../core/stream/names';
import { G } from '../../../../core/math/dynamics-units';
import { C_II } from './front';
import { atOnce } from '../../slices';

export const STIR_N = 64;
/** Longest eddies per tile period. */
export const STIR_CYCLES = 3;
export const LARSON_KMS = 1;
const LARSON = LARSON_KMS * 1e5;
/** Eddy scale over the mean front radius [A]: flows cross the cavity, the largest eddies are a fraction of it. */
export const STIR_SCALE = 0.4;
export const stirLength = (meanRPc: number) => STIR_SCALE * meanRPc;
/** rms displacement (pc, all three components together) by eddies up to L pc. */
export const stirPush = (L: number) => Math.min(LARSON / C_II * L ** 1.5, STIR_MAX * L);
/**
 * Most the longest eddies may push gas, over their size. Eddies of a fluid never carry two pieces of gas to one place,
 * but a push read off a fixed pattern does once its strain nears 1: at 0.25 L it folded back on itself over 19% of the
 * volume and at 0.4 L over 40%, which drew sheets of thin parallel lines. At 0.08 L, with the finer reading, 0.03% is left.
 */
export const STIR_MAX = 0.08;
/** The same tile eight times finer: its own push over L, by the same law (8^-1.5 of the longest) and the same strain. */
export const stirFine = (L: number) => Math.min(8 ** -1.5 * LARSON / C_II * L ** 1.5, STIR_MAX * L / 8);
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
/** How far (in the small eddies' largest push) from the front they are left out: there they only stir gas that is all lit or all dark. */
export const EDDY_NEAR = [4, 6] as const;
/** pc per km/s Myr. */
export const KMS_MYR = 1.0227;
/** Eddy speed at 1 pc (km/s, all three components) in gas bound at this column (Msun/pc^2): sigma^2 / R = 2 pi G S / 5 [D, gather.ts]. */
export const boundEddy = (column: number) => Math.sqrt(3 * 2 * Math.PI * G * 1000 * column / 5);
/**
 * Displacement (in L) after the largest strain: xyz per cell. A smaller strain takes its share of it, along the straight
 * line: that is 0.025 L rms from the followed path at a strain of 1/16 and 0.033 L at 1/8 [M], and it folds less than the whole.
 */
export const stirFlow = (tile: Float32Array, n = STIR_N): Float32Array => atOnce(stirFlowSteps(tile, n));
export function* stirFlowSteps(tile: Float32Array, n = STIR_N): Generator<void, Float32Array> {
  const N = n ** 3, m = n - 1, at = new Float64Array(3 * N), v = new Float64Array(3), step = 0.03125, cells = n / STIR_CYCLES;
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
/** rms of the log density inside the ionised gas: ln(1 + (b M)^2) at the same speed, M = s(L) / cII; b = 0.4. */
export const clumpSigma = (L: number, b = 0.4) => Math.sqrt(Math.log1p((b * LARSON / C_II * Math.sqrt(L)) ** 2));

/** Tile with the magnetic field along x; `stretch` >= 1 lengthens structure that way. */
export const stirTile = (stretch: number, n = STIR_N): Float32Array => atOnce(stirTileSteps(stretch, n));
export function* stirTileSteps(stretch: number, n = STIR_N): Generator<void, Float32Array> {
  const N = n ** 3, out = new Float32Array(4 * N);
  const wave = (i: number) => i <= n / 2 ? i : i - n;
  const noise: { re: Float64Array; im: Float64Array }[] = [];
  for (let c = 0; c < 4; c++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      if (!(i & 16383)) yield;
      re[i] = Math.sqrt(-2 * Math.log(1 - randF32(0x57112, STREAM_PHOTO_DUST, i, 2 * c))) * Math.cos(2 * Math.PI * randF32(0x57112, STREAM_PHOTO_DUST, i, 2 * c + 1));
    }
    fft3(re, im, n, false);
    yield;
    noise.push({ re, im });
  }
  const spec = [0, 1, 2, 3].map(() => ({ re: new Float64Array(N), im: new Float64Array(N) }));
  for (let i = 0; i < N; i++) {
    if (!(i & 16383)) yield;
    const k = [wave(i % n), wave(Math.floor(i / n) % n), wave(Math.floor(i / n / n))];
    const k2 = k[0]! ** 2 + k[1]! ** 2 + k[2]! ** 2;
    // Leave two cells per cycle of margin for trilinear reads.
    if (k2 < STIR_CYCLES ** 2 || k2 > (n / 4) ** 2) continue;
    const e2 = k2 + (stretch * stretch - 1) * k[0]! ** 2;
    // Displacement ~ L^1.5 per octave: 3D power k^-6; the curl adds one k. Density: k^-11/3.
    const a = e2 ** (-6 / 4) / Math.sqrt(k2), b = e2 ** (-11 / 12);
    for (let c = 0; c < 3; c++) {
      const p = (c + 1) % 3, q = (c + 2) % 3;
      // i k x A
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
    for (let i = 0; i < N; i++) v += s.re[i]! ** 2 / N;
    if (c < 3) push += v; else for (let i = 0; i < N; i++) out[4 * i + 3] = s.re[i]! / Math.sqrt(v);
  }
  for (let c = 0; c < 3; c++) for (let i = 0; i < N; i++) out[4 * i + c] = spec[c]!.re[i]! / Math.sqrt(push);
  return out;
}

/** Trilinear periodic read; u in tile periods. */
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
