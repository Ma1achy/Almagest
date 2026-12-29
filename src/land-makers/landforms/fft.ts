// Complex 2D Fourier transform on a square power-of-two grid, in place. Plain radix 2; own tables.
export class Fft2 {
  n: number; c: Float64Array; s: Float64Array; rev: Uint32Array;
  constructor(n: number) {
    this.n = n; const h = n / 2, b = Math.log2(n); if (b % 1) throw new Error('side must be a power of two');
    this.c = Float64Array.from({ length: h }, (_, i) => Math.cos(2 * Math.PI * i / n)); this.s = Float64Array.from({ length: h }, (_, i) => Math.sin(2 * Math.PI * i / n));
    this.rev = new Uint32Array(n); for (let i = 0; i < n; i++) { let r = 0; for (let k = 0; k < b; k++) if (i & (1 << k)) r |= 1 << (b - 1 - k); this.rev[i] = r; }
  }
  /** Rows of re, im; then the same after a transpose. Output is left transposed: element (kx, ky) sits at kx * n + ky. */
  run(re: Float32Array, im: Float32Array, inverse: boolean): void { this.rows(re, im, inverse); this.flip(re); this.flip(im); this.rows(re, im, inverse); if (inverse) { const k = 1 / (this.n * this.n); for (let i = 0; i < re.length; i++) { re[i]! *= k; im[i]! *= k; } } }
  private flip(a: Float32Array) { const n = this.n, B = 32; for (let y = 0; y < n; y += B) for (let x = y; x < n; x += B) for (let j = y; j < y + B && j < n; j++) for (let i = Math.max(x, j + 1); i < x + B && i < n; i++) { const p = j * n + i, q = i * n + j, t = a[p]!; a[p] = a[q]!; a[q] = t; } }
  private rows(re: Float32Array, im: Float32Array, inverse: boolean) {
    const n = this.n, g = inverse ? 1 : -1;
    for (let y = 0; y < n; y++) {
      const o = y * n;
      for (let i = 0; i < n; i++) { const r = this.rev[i]!; if (r > i) { let t = re[o + i]!; re[o + i] = re[o + r]!; re[o + r] = t; t = im[o + i]!; im[o + i] = im[o + r]!; im[o + r] = t; } }
      for (let m = 1, d = n / 2; m < n; m *= 2, d /= 2) for (let k = 0; k < m; k++) {
        const c = this.c[k * d]!, s = g * this.s[k * d]!;
        for (let i = o + k; i < o + n; i += 2 * m) { const j = i + m, a = re[j]!, b = im[j]!, x = a * c - b * s, z = a * s + b * c, u = re[i]!, v = im[i]!; re[j] = u - x; im[j] = v - z; re[i] = u + x; im[i] = v + z; }
      }
    }
  }
}
