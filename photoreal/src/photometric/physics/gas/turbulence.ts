import { f32ToF16Bits } from '../../types';
import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';

// Isothermal mixed driving. Burkhart & Lazarian 2012 (1205.3792)
// measure the projection factor for log column, not volume density.
export function logVariance(mach: number) {
  return Math.log1p((.4 * mach) ** 2);
}
export const columnSigma = (mach: number) => Math.sqrt(.11 * logVariance(mach));

// A periodic Gaussian random field. Filter independent complex Gaussian
// Fourier modes, then take the real part of the transform. The shell
// integral adds two powers of k (Federrath+2010 Fig 14, solenoidal
// and compressive slopes 1.56 and 2.32, mixed driving proxy 5/3).
export const size = 64;
export function turbulentCube() {
  const n = size, count = n ** 3;
  const a = new Float64Array(count), b = new Float64Array(count);
  const freq = (i: number) => Math.min(i % n, n - i % n);
  for (let i = 0; i < count; ++i) {
    const k2 = freq(i) ** 2 + freq(i >> 6) ** 2 + freq(i >> 12) ** 2;
    if (k2 < 4 || k2 > n * n / 4) continue;
    const r = Math.sqrt(-2 * Math.log(1 - randF32(0, STREAM_PHOTO_DUST, i, 0))) * k2 ** (-11 / 12);
    const theta = 2 * Math.PI * randF32(0, STREAM_PHOTO_DUST, i, 1);
    a[i] = r * Math.cos(theta);
    b[i] = r * Math.sin(theta);
  }
  // Radix-2 FFT along each axis. Normalisation follows the last pass.
  for (const stride of [1, n, n * n]) {
    for (let line = 0; line < n * n; line++) {
      const start = line % stride + Math.floor(line / stride) * n * stride;
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        while (j & bit) { j ^= bit; bit >>= 1; }
        j ^= bit;
        if (i >= j) continue;
        const x = start + i * stride, y = start + j * stride;
        const re = a[x]!, im = b[x]!;
        a[x] = a[y]!; b[x] = b[y]!; a[y] = re; b[y] = im;
      }
      for (let half = 1; half < n; half *= 2) {
        for (let j = 0; j < half; j++) {
          const c = Math.cos(Math.PI * j / half), s = Math.sin(Math.PI * j / half);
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

// Preintegrate the *density* (never the logarithm) over dyadic
// footprints. The four channels bracket the driving amplitude at 0.25 intervals.
// Linear interpolation preserves the DC term at all Mach numbers.
export function columnMips() {
  const field = turbulentCube();
  let level = new Float32Array(field.length * 4);
  for (let c = 0; c < 4; ++c) {
    const sigma = (c + 1) / 4;
    let sum = 0;
    for (let i = 0; i < field.length; i++) {
      // Thin compressed sheets on folded level surfaces. The ridge
      // term is integrated before filtering, just like the diffuse
      // component. It cannot create mass in an unresolved pixel.
      const z = (field[i]! / 255 - .5) * 10;
      const rim = Math.exp(-.5 * ((z - .8) / .24) ** 2);
      sum += level[4*i+c] = Math.exp(sigma * (.92 * z + 2.65 * rim));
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
