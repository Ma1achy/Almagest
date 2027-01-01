import { fft1 } from '../../core/math/fourier/fft';
export { fft1 };

export function fft2(re: Float32Array, im: Float32Array, n: number, sign: 1 | -1, rows = n, band = n) {
  const a = new Float64Array(n), b = new Float64Array(n);
  for (let y = 0; y < rows; y++) {
    a.set(re.subarray(y * n, y * n + n)); b.set(im.subarray(y * n, y * n + n));
    fft1(a, b, sign);
    re.set(a, y * n); im.set(b, y * n);
  }
  const A = Array.from({ length: 8 }, () => new Float64Array(n)), B = Array.from({ length: 8 }, () => new Float64Array(n));
  const wide = Math.min(8, n);
  for (let x = 0; x < n; x += wide) {
    if (x > band && x + wide <= n - band) continue;
    for (let y = 0; y < n; y++) for (let k = 0; k < wide; k++) { A[k]![y] = re[y * n + x + k]!; B[k]![y] = im[y * n + x + k]!; }
    for (let k = 0; k < wide; k++) fft1(A[k]!, B[k]!, sign);
    for (let y = 0; y < n; y++) for (let k = 0; k < wide; k++) { re[y * n + x + k] = A[k]![y]!; im[y * n + x + k] = B[k]![y]!; }
  }
}
