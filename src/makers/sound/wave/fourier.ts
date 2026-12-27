import { TWO_PI } from '../time';

// source: Cooley and Tukey 1965, radix 2 in place; the way back divides by the length.
export function fourier(re: Float64Array, im: Float64Array, back: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (back ? TWO_PI : -TWO_PI) / size, half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(angle * k), s = Math.sin(angle * k);
      for (let i = k; i < n; i += size) {
        const j = i + half, vr = re[j]! * c - im[j]! * s, vi = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - vr; im[j] = im[i]! - vi;
        re[i] = re[i]! + vr; im[i] = im[i]! + vi;
      }
    }
  }
  if (back) for (let i = 0; i < n; i++) { re[i] = re[i]! / n; im[i] = im[i]! / n; }
}
