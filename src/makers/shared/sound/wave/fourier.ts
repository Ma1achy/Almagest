import { TWO_PI } from '../time';

// source: Cooley and Tukey 1965, radix 2 in place; the way back divides by the length.
export function fourier(re: Float64Array, im: Float64Array, back: boolean): void {
  const count = re.length;
  for (let i = 1, reversed = 0; i < count; i++) {
    let bit = count >> 1;
    while (reversed & bit) {
      reversed ^= bit;
      bit >>= 1;
    }
    reversed ^= bit;
    if (i < reversed) {
      const tempRe = re[i]!;
      re[i] = re[reversed]!;
      re[reversed] = tempRe;
      const tempIm = im[i]!;
      im[i] = im[reversed]!;
      im[reversed] = tempIm;
    }
  }
  for (let size = 2; size <= count; size <<= 1) {
    const angle = (back ? TWO_PI : -TWO_PI) / size;
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const cosA = Math.cos(angle * k);
      const sinA = Math.sin(angle * k);
      for (let i = k; i < count; i += size) {
        const j = i + half;
        const vr = re[j]! * cosA - im[j]! * sinA;
        const vi = re[j]! * sinA + im[j]! * cosA;
        re[j] = re[i]! - vr;
        im[j] = im[i]! - vi;
        re[i] = re[i]! + vr;
        im[i] = im[i]! + vi;
      }
    }
  }
  if (back) {
    for (let i = 0; i < count; i++) {
      re[i] = re[i]! / count;
      im[i] = im[i]! / count;
    }
  }
}
