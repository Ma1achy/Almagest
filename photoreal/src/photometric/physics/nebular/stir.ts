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
import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';
import { C_II } from './front';

export const STIR_N = 64;
/** Longest eddies per tile period. */
export const STIR_CYCLES = 3;
const LARSON = 1.0e5;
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
/** rms of the log density inside the ionised gas: ln(1 + (b M)^2) at the same speed, M = s(L) / cII; b = 0.4. */
export const clumpSigma = (L: number, b = 0.4) => Math.sqrt(Math.log1p((b * LARSON / C_II * Math.sqrt(L)) ** 2));

/** Tile with the magnetic field along x; `stretch` >= 1 lengthens structure that way. */
export function stirTile(stretch: number, n = STIR_N): Float32Array {
  const N = n ** 3, out = new Float32Array(4 * N);
  const wave = (i: number) => i <= n / 2 ? i : i - n;
  const noise = [0, 1, 2, 3].map(c => {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      re[i] = Math.sqrt(-2 * Math.log(1 - randF32(0x57112, STREAM_PHOTO_DUST, i, 2 * c))) * Math.cos(2 * Math.PI * randF32(0x57112, STREAM_PHOTO_DUST, i, 2 * c + 1));
    }
    fft3(re, im, n, false);
    return { re, im };
  });
  const spec = [0, 1, 2, 3].map(() => ({ re: new Float64Array(N), im: new Float64Array(N) }));
  for (let i = 0; i < N; i++) {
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
  spec.forEach((s, c) => {
    fft3(s.re, s.im, n, true);
    let v = 0;
    for (let i = 0; i < N; i++) v += s.re[i]! ** 2 / N;
    if (c < 3) push += v; else for (let i = 0; i < N; i++) out[4 * i + 3] = s.re[i]! / Math.sqrt(v);
  });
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
