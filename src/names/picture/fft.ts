/** Complex Fourier transform of a power-of-two square, in place, on separate real and imaginary parts. No scaling either way. */
interface Plan { n: number; cos: Float64Array; sin: Float64Array; flip: Uint32Array }
const plans = new Map<number, Plan>();
function plan(n: number): Plan {
  let p = plans.get(n);
  if (p) return p;
  if (n < 2 || n & n - 1) throw new RangeError('Not a power of two');
  const bits = Math.log2(n), flip = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << bits - 1 - b; flip[i] = r; }
  p = { n, flip, cos: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)),
    sin: Float64Array.from({ length: n / 2 }, (_, i) => Math.sin(2 * Math.PI * i / n)) };
  plans.set(n, p);
  return p;
}
/** `sign` -1 forwards, +1 back. */
export function fft1(re: Float64Array, im: Float64Array, sign: 1 | -1) {
  const { n, cos, sin, flip } = plan(re.length);
  for (let i = 0; i < n; i++) {
    const j = flip[i]!;
    if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; }
  }
  // The first two steps together: their turns are only signs.
  if (n >= 4) for (let i = 0; i < n; i += 4) {
    const a = re[i]! + re[i + 1]!, b = im[i]! + im[i + 1]!, c = re[i]! - re[i + 1]!, d = im[i]! - im[i + 1]!;
    const e = re[i + 2]! + re[i + 3]!, f = im[i + 2]! + im[i + 3]!, g = sign * (re[i + 2]! - re[i + 3]!), h = sign * (im[i + 2]! - im[i + 3]!);
    re[i] = a + e; im[i] = b + f; re[i + 2] = a - e; im[i + 2] = b - f;
    re[i + 1] = c - h; im[i + 1] = d + g; re[i + 3] = c + h; im[i + 3] = d - g;
  }
  for (let half = n >= 4 ? 4 : 1; half < n; half *= 2) {
    const jump = n / (2 * half);
    for (let i0 = 0; i0 < n; i0 += 2 * half) {
      for (let i = i0, q = 0; i < i0 + half; i++, q += jump) {
        const c = cos[q]!, s = sign * sin[q]!, j = i + half, x = re[j]! * c - im[j]! * s, y = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - x; im[j] = im[i]! - y; re[i]! += x; im[i]! += y;
      }
    }
  }
}
/** `rows` limits the first pass to the rows that hold anything; `band` the result to waves of -band to band across. */
export function fft2(re: Float32Array, im: Float32Array, n: number, sign: 1 | -1, rows = n, band = n) {
  const a = new Float64Array(n), b = new Float64Array(n);
  for (let y = 0; y < rows; y++) {
    a.set(re.subarray(y * n, y * n + n)); b.set(im.subarray(y * n, y * n + n));
    fft1(a, b, sign);
    re.set(a, y * n); im.set(b, y * n);
  }
  // Columns eight at a time, so that a line of memory is fetched once.
  const A = Array.from({ length: 8 }, () => new Float64Array(n)), B = Array.from({ length: 8 }, () => new Float64Array(n));
  const wide = Math.min(8, n);
  for (let x = 0; x < n; x += wide) {
    if (x > band && x + wide <= n - band) continue;
    for (let y = 0; y < n; y++) for (let k = 0; k < wide; k++) { A[k]![y] = re[y * n + x + k]!; B[k]![y] = im[y * n + x + k]!; }
    for (let k = 0; k < wide; k++) fft1(A[k]!, B[k]!, sign);
    for (let y = 0; y < n; y++) for (let k = 0; k < wide; k++) { re[y * n + x + k] = A[k]![y]!; im[y * n + x + k] = B[k]![y]!; }
  }
}
