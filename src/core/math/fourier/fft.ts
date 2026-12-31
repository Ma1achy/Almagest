import { broken } from '../../result';
import { turn } from '../det';

type Samples = Float32Array | Float64Array;
type Plan = { swaps: number[]; cos: Float64Array; sin: Float64Array };
const plans = new Map<number, Plan>();

export function radixTwoLength(n: number) {
  return Number.isSafeInteger(n) && n >= 1 && n <= 0x80000000 && (n & (n - 1)) === 0;
}

function plan(n: number): Plan {
  const cached = plans.get(n);
  if (cached) return cached;
  if (!radixTwoLength(n)) broken('FFT length must be a power of two', RangeError);
  const swaps: number[] = [];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >>> 1;
    while (j & bit) { j ^= bit; bit >>>= 1; }
    j ^= bit;
    if (i < j) swaps.push(i, j);
  }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    const root = turn(i / n);
    cos[i] = root.c;
    sin[i] = root.s;
  }
  const made = { swaps, cos, sin };
  plans.set(n, made);
  return made;
}

// source: Cooley and Tukey (1965), radix 2, unnormalised in both directions.
export function fftLine(re: Samples, im: Samples, offset: number, stride: number, n: number, sign: -1 | 1) {
  const { swaps, cos, sin } = plan(n);
  for (let k = 0; k < swaps.length; k += 2) {
    const i = offset + swaps[k]! * stride, j = offset + swaps[k + 1]! * stride;
    const r = re[i]!, m = im[i]!;
    re[i] = re[j]!; im[i] = im[j]!;
    re[j] = r; im[j] = m;
  }
  for (let half = 1; half < n; half *= 2) {
    const jump = n / (2 * half);
    for (let start = 0; start < n; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const i = offset + (start + k) * stride, j = i + half * stride;
        const c = cos[k * jump]!, s = sign * sin[k * jump]!;
        const x = re[j]! * c - im[j]! * s, y = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - x; im[j] = im[i]! - y;
        re[i]! += x; im[i]! += y;
      }
    }
  }
}

export function fft1(re: Float64Array, im: Float64Array, sign: -1 | 1) {
  fftLine(re, im, 0, 1, re.length, sign);
}

export function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  fft1(re, im, inverse ? 1 : -1);
}

export function fft1dStrided(re: Float64Array, im: Float64Array, offset: number, stride: number, n: number, inverse: boolean) {
  fftLine(re, im, offset, stride, n, inverse ? 1 : -1);
  if (inverse) for (let k = 0; k < n; k++) {
    const i = offset + k * stride;
    re[i]! /= n;
    im[i]! /= n;
  }
}

export function fft3(re: Float64Array, im: Float64Array, n: number, inverse: boolean) {
  for (const stride of [1, n, n * n]) {
    for (let line = 0; line < n * n; line++) {
      const start = line % stride + Math.floor(line / stride) * n * stride;
      fftLine(re, im, start, stride, n, inverse ? 1 : -1);
    }
  }
}
