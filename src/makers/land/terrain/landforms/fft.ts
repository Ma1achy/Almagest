import { fftLine, radixTwoLength } from '../../../../core/math/fourier/fft';
import { broken } from '../../../../core/result';
export class Fft2 {
  constructor(readonly n: number) {
    if (!radixTwoLength(n)) broken('side must be a power of two');
  }
  run(re: Float32Array, im: Float32Array, inverse: boolean): void { this.rows(re, im, inverse); this.flip(re); this.flip(im); this.rows(re, im, inverse); if (inverse) { const k = 1 / (this.n * this.n); for (let i = 0; i < re.length; i++) { re[i]! *= k; im[i]! *= k; } } }
  private flip(a: Float32Array) { const n = this.n, B = 32; for (let y = 0; y < n; y += B) for (let x = y; x < n; x += B) for (let j = y; j < y + B && j < n; j++) for (let i = Math.max(x, j + 1); i < x + B && i < n; i++) { const p = j * n + i, q = i * n + j, t = a[p]!; a[p] = a[q]!; a[q] = t; } }
  private rows(re: Float32Array, im: Float32Array, inverse: boolean) {
    for (let y = 0; y < this.n; y++) fftLine(re, im, y * this.n, 1, this.n, inverse ? 1 : -1);
  }
}
