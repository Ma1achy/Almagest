import { f32ToF16Bits } from '../../../types';
import { params as p } from '../../data/params';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../universe/stream/names';

// Isothermal turbulence with driving parameter b (Federrath+2010,
// 0905.1060). The magnetic factor beta / (beta + 1) of Federrath & Klessen
// 2012 (1209.2856) is left out: The Well MHD_256 at Ms 7 gives sigma_s
// 1.10 at MA 0.7 and 1.11 at MA 2, where it would predict a factor of 2.
export function logVariance(mach: number, b = p.drivingB) {
  return Math.log1p((b * mach) ** 2);
}
// Burkhart & Lazarian 2012 (1205.3792) measure the projection factor for
// log column, not volume density. MHD_256 projected through one box (two
// driving scales) gives sigma_lnN^2 / sigma_s^2 = 0.10-0.15.
export const columnSigma = (mach: number, b = p.drivingB) => Math.sqrt(.11 * logVariance(mach, b));

// The per-pixel disc column of the cold phase (raster `diffuse`): Ms 15
// for 7 km/s HI dispersion (Kalberla & Kerp 2009, 0901.4975) at the
// 0.8 km/s sound speed of 100 K gas, so sigma_lnN 0.63 at b 0.4. It is
// the product of two independent channels of log sigma LOG_STD each.
export const MACH_CNM = Math.sqrt(3) * 7 / .8;
export const discSigma = (b = p.drivingB) => columnSigma(MACH_CNM, b) / (LOG_STD * Math.SQRT2);

// source: The Well boxes (MA <= 0.7 and MA >= 2)
export function regimeWeight(alfvenMach: number) {
  const x = Math.max(0, Math.min(1, (alfvenMach - .7) / 1.3));
  return 1 - x * x * (3 - 2 * x);
}
export const fieldStretch = (alfvenMach: number) => 1 + (p.fieldStretch - 1) * regimeWeight(alfvenMach);

// source: Federrath+2010 Fig 14
export const size = 64;
export function turbulentCube(slope = 11 / 3) {
  const n = size, count = n ** 3;
  const a = new Float64Array(count), b = new Float64Array(count);
  const freq = (i: number) => Math.min(i % n, n - i % n);
  for (let i = 0; i < count; ++i) {
    const k2 = freq(i) ** 2 + freq(i >> 6) ** 2 + freq(i >> 12) ** 2;
    if (k2 < 4 || k2 > n * n / 4) continue;
    const r = Math.sqrt(-2 * Math.log(1 - randF32(0, STREAM_PHOTO_DUST, i, 0))) * k2 ** (-slope / 4);
    const theta = 2 * Math.PI * randF32(0, STREAM_PHOTO_DUST, i, 1);
    a[i] = r * Math.cos(theta);
    b[i] = r * Math.sin(theta);
  }
  const swaps: number[] = [];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) swaps.push(i, j);
  }
  const cos = new Float64Array(n), sin = new Float64Array(n);
  for (let half = 1; half < n; half *= 2) for (let j = 0; j < half; j++) {
    cos[half + j] = Math.cos(Math.PI * j / half);
    sin[half + j] = Math.sin(Math.PI * j / half);
  }
  for (const stride of [1, n, n * n]) {
    for (let line = 0; line < n * n; line++) {
      const start = line % stride + Math.floor(line / stride) * n * stride;
      for (let k = 0; k < swaps.length; k += 2) {
        const x = start + swaps[k]! * stride, y = start + swaps[k + 1]! * stride;
        const re = a[x]!, im = b[x]!;
        a[x] = a[y]!; b[x] = b[y]!; a[y] = re; b[y] = im;
      }
      for (let half = 1; half < n; half *= 2) {
        for (let j = 0; j < half; j++) {
          const c = cos[half + j]!, s = sin[half + j]!;
          for (let k = j; k < n; k += 2 * half) {
            const x = start + k * stride, y = x + half * stride;
            const re = a[y]! * c - b[y]! * s, im = b[y]! * c + a[y]! * s;
            a[y] = a[x]! - re; b[y] = b[x]! - im;
            a[x]! += re; b[x]! += im;
          }
        }
      }
    }
  }
  const rms = Math.sqrt(a.reduce((s, x) => s + x*x, 0) / count);
  return Uint8Array.from(a, x => Math.round(255 * Math.max(0, Math.min(1, .5 + x / (10 * rms)))));
}

const LOG_STD = 1.46;

export function columnMips(field = turbulentCube()) {
  let level = new Float32Array(field.length * 4);
  for (let c = 0; c < 4; ++c) {
    const sigma = (c + 1) / 4;
    let sum = 0;
    for (let i = 0; i < field.length; i++) {
      const z = (field[i]! / 255 - .5) * 10;
      sum += level[4*i+c] = Math.exp(sigma * LOG_STD * z);
    }
    for (let i = c; i < level.length; i += 4) level[i]! *= field.length / sum;
  }
  const result = [];
  for (let n = size; ; n >>= 1) {
    result.push({ n, data: Uint16Array.from(level, f32ToF16Bits) });
    if (n === 1) return result;
    const next = new Float32Array(level.length / 8);
    const h = n >> 1;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const src = 4 * (x + n * (y + n * z));
      const dst = 4 * ((x >> 1) + h * ((y >> 1) + h * (z >> 1)));
      for (let c = 0; c < 4; c++) next[dst+c]! += level[src+c]! / 8;
    }
    level = next;
  }
}

// source: The Well MHD_256 projections (-2.64 +- 0.31)
export const columnTile = () => columnMips(turbulentCube(14 / 3));
