// TypeScript twins of S1, S2, S3, S5, S6 and S8 in tools/ism-distill/ism_stats.py.
// Same definitions, boundaries and fits; ism-stats-parity.test.ts compares
// them with the Python values on shared fixtures. Maps are row-major
// Float64Array of ny rows by nx columns; x is the column axis.

export interface Map2 { data: Float64Array; nx: number; ny: number }

const TRUNCATE = 4;

/** Numerical Recipes 32-bit LCG, uniform in [0, 1). Same stream as fixtures.Lcg. */
export class Lcg {
  private x: number;
  constructor(seed: number) { this.x = seed >>> 0; }
  next(): number {
    this.x = (Math.imul(1664525, this.x) + 1013904223) >>> 0;
    return this.x / 4294967296;
  }
}

/** fixtures.parity_map: power-law plane waves, exponentiated, with three rims. */
export function parityMap(nx = 128, ny = 64, waves = 64, seed = 7): Map2 {
  const r = new Lcg(seed);
  const u = new Float64Array(nx * ny);
  for (let w = 0; w < waves; w++) {
    const kx = Math.floor(r.next() * 25) - 12;
    const ky = Math.floor(r.next() * 13) - 6;
    const ph = 2 * Math.PI * r.next();
    const k = Math.hypot(kx, ky);
    if (k === 0) continue;
    const amp = k ** -1.3;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++)
      u[y * nx + x]! += amp * Math.cos(2 * Math.PI * (kx * x / nx + ky * y / ny) + ph);
  }
  const m = mean(u), sd = std(u);
  const a = Float64Array.from(u, v => Math.exp(0.9 * ((v - m) / sd)));
  for (let i = 0; i < 3; i++) {
    const cx = 16 + r.next() * (nx - 32), cy = 12 + r.next() * (ny - 24), rad = 4 + r.next() * 6;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const d = Math.hypot(x - cx, y - cy), j = y * nx + x;
      a[j] = a[j]! * (0.25 + 0.75 * (1 - Math.exp(-((d / rad) ** 4)))) + 1.5 * Math.exp(-(((d - rad) / 1.2) ** 2));
    }
  }
  return { data: a, nx, ny };
}

// ------------------------------------------------------------------ helpers

export function mean(v: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i]!;
  return s / v.length;
}

export function std(v: ArrayLike<number>): number {
  const m = mean(v);
  let s = 0;
  for (let i = 0; i < v.length; i++) s += (v[i]! - m) ** 2;
  return Math.sqrt(s / v.length);
}

export function median(v: ArrayLike<number>): number {
  const s = Float64Array.from(v).sort();
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2]! : 0.5 * (s[n / 2 - 1]! + s[n / 2]!);
}

export function logField(a: Map2): Map2 {
  const m = mean(a.data);
  return { ...a, data: Float64Array.from(a.data, v => Math.log(v / m)) };
}

/** Least-squares slope of ln y against ln x over finite positive pairs. */
export function fitSlope(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const lx: number[] = [], ly: number[] = [];
  for (let i = 0; i < x.length; i++)
    if (x[i]! > 0 && y[i]! > 0 && Number.isFinite(y[i]!)) { lx.push(Math.log(x[i]!)); ly.push(Math.log(y[i]!)); }
  if (lx.length < 2) return NaN;
  const mx = mean(lx), my = mean(ly);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < lx.length; i++) { sxy += (lx[i]! - mx) * (ly[i]! - my); sxx += (lx[i]! - mx) ** 2; }
  return sxy / sxx;
}

export function gaussKernel(sigma: number): Float64Array {
  const r = Math.floor(TRUNCATE * sigma + 0.5);
  const k = new Float64Array(2 * r + 1);
  for (let i = -r; i <= r; i++) k[i + r] = Math.exp(-0.5 * (i / sigma) ** 2);
  const s = k.reduce((p, q) => p + q, 0);
  return k.map(v => v / s);
}

// One separable pass along x (axis 1) or y (axis 0). 'reflect' is scipy's
// half-sample symmetric boundary; 'zero' is mode='constant', cval=0.
function convolve1d(f: Map2, k: Float64Array, axis: 0 | 1, mode: 'reflect' | 'zero'): Map2 {
  const { nx, ny } = f, r = (k.length - 1) / 2, out = new Float64Array(nx * ny);
  const n = axis === 1 ? nx : ny;
  const at = (i: number) => {
    if (mode === 'zero') return i < 0 || i >= n ? -1 : i;
    const p = ((i % (2 * n)) + 2 * n) % (2 * n);
    return p < n ? p : 2 * n - 1 - p;
  };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    let s = 0;
    for (let j = -r; j <= r; j++) {
      const i = at((axis === 1 ? x : y) + j);
      if (i < 0) continue;
      s += k[j + r]! * f.data[axis === 1 ? y * nx + i : i * nx + x]!;
    }
    out[y * nx + x] = s;
  }
  return { data: out, nx, ny };
}

/** scipy.ndimage.gaussian_filter(mode='reflect', truncate=4). */
export function smooth(f: Map2, sigma: number): Map2 {
  if (sigma <= 0) return f;
  const k = gaussKernel(sigma);
  return convolve1d(convolve1d(f, k, 0, 'reflect'), k, 1, 'reflect');
}

function convZero(f: Map2, sigma: number): Map2 {
  const k = gaussKernel(sigma);
  return convolve1d(convolve1d(f, k, 0, 'zero'), k, 1, 'zero');
}

// ------------------------------------------------------------------ S1

export function pdfStats(a: Map2, tailQ = 0.95) {
  const m = mean(a.data);
  const n = Float64Array.from(a.data, v => v / m);
  const s = Float64Array.from(n, Math.log);
  const mu = mean(s), sd = std(s);
  let m3 = 0, m4 = 0, tot = 0, hi = 0;
  for (let i = 0; i < s.length; i++) {
    const z = (s[i]! - mu) / sd;
    m3 += z ** 3; m4 += z ** 4; tot += n[i]!;
    if (z > 3) hi += n[i]!;
  }
  const srt = Float64Array.from(n).sort();
  const k = Math.floor((1 - tailQ) * srt.length);
  const tmin = srt[srt.length - k - 1]!;
  let l = 0;
  for (let i = srt.length - k; i < srt.length; i++) l += Math.log(srt[i]! / tmin);
  return {
    sigma_s: sd, mean_s: mu, skew_s: m3 / s.length, kurt_s: m4 / s.length - 3, sigma_lin: std(n),
    s_tail: Math.log(tmin), tail_alpha: k > 0 ? -(k / l) : NaN, mass_frac_z3: hi / tot,
  };
}

// ------------------------------------------------------------------ S2

function fft1d(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if ((n & (n - 1)) === 0) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len;
      for (let i = 0; i < n; i += len) for (let j = 0; j < len / 2; j++) {
        const wr = Math.cos(ang * j), wi = Math.sin(ang * j);
        const a = i + j, b = a + len / 2;
        const xr = re[b]! * wr - im[b]! * wi, xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi; re[a] = re[a]! + xr; im[a] = im[a]! + xi;
      }
    }
    return;
  }
  // Direct DFT for other lengths (render windows are small).
  const or = new Float64Array(n), oi = new Float64Array(n);
  for (let k = 0; k < n; k++) for (let t = 0; t < n; t++) {
    const a = -2 * Math.PI * ((k * t) % n) / n;
    or[k] = or[k]! + re[t]! * Math.cos(a) - im[t]! * Math.sin(a);
    oi[k] = oi[k]! + re[t]! * Math.sin(a) + im[t]! * Math.cos(a);
  }
  re.set(or); im.set(oi);
}

/** |FFT2|^2 / N^2 of a real map. */
export function power2(f: Map2): Float64Array {
  const { nx, ny } = f, re = Float64Array.from(f.data), im = new Float64Array(nx * ny);
  const m = mean(re);
  for (let i = 0; i < re.length; i++) re[i] = re[i]! - m;
  const rr = new Float64Array(nx), ri = new Float64Array(nx);
  for (let y = 0; y < ny; y++) {
    rr.set(re.subarray(y * nx, y * nx + nx)); ri.set(im.subarray(y * nx, y * nx + nx));
    fft1d(rr, ri);
    re.set(rr, y * nx); im.set(ri, y * nx);
  }
  const cr = new Float64Array(ny), ci = new Float64Array(ny);
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) { cr[y] = re[y * nx + x]!; ci[y] = im[y * nx + x]!; }
    fft1d(cr, ci);
    for (let y = 0; y < ny; y++) { re[y * nx + x] = cr[y]!; im[y * nx + x] = ci[y]!; }
  }
  const N2 = (nx * ny) ** 2;
  return Float64Array.from(re, (v, i) => (v * v + im[i]! * im[i]!) / N2);
}

const freq = (i: number, n: number) => (i < Math.ceil(n / 2) ? i : i - n) * (1 / n);

/** Shell sums of |F|^2 at integer k in units of 1 / min(nx, ny), with the x- and y-directed parts. */
export function shellSpectrum(f: Map2) {
  const { nx, ny } = f, n = Math.min(nx, ny), P = power2(f);
  const E = new Float64Array(n >> 1), Ex = new Float64Array(n >> 1), Ey = new Float64Array(n >> 1);
  const tan30 = Math.tan(Math.PI / 6);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const kx = freq(x, nx) * n, ky = freq(y, ny) * n;
    const b = Math.floor(Math.sqrt(kx * kx + ky * ky) + 0.5);
    if (b < 1 || b >= n >> 1) continue;
    const p = P[y * nx + x]!;
    E[b] = E[b]! + p;
    if (Math.abs(ky) <= tan30 * Math.abs(kx)) Ex[b] = Ex[b]! + p;
    if (Math.abs(kx) <= tan30 * Math.abs(ky)) Ey[b] = Ey[b]! + p;
  }
  const kb = Array.from({ length: (n >> 1) - 1 }, (_, i) => i + 1);
  return { kb, E: kb.map(k => E[k]!), Ex: kb.map(k => Ex[k]!), Ey: kb.map(k => Ey[k]!) };
}

/** S2 without apodisation: E(k) slopes of ln N and N over 4 <= k <= n/4. */
export function powerStats(a: Map2, kmin = 4) {
  const s = logField(a);
  const lin = { ...s, data: Float64Array.from(s.data, Math.exp) };
  const out: Record<string, number> = {};
  for (const [tag, f] of [['s', s], ['N', lin]] as const) {
    const { kb, E, Ex, Ey } = shellSpectrum(f);
    const top = Math.floor(Math.min(f.nx, f.ny) / 4);
    const r = kb.map(k => k >= kmin && k <= top);
    out[`slope_${tag}`] = fitSlope(kb.filter((_, i) => r[i]), E.filter((_, i) => r[i]));
    const sx = Ex.reduce((p, v, i) => p + (r[i] ? v : 0), 0), sy = Ey.reduce((p, v, i) => p + (r[i] ? v : 0), 0);
    out[`aniso_${tag}`] = sy > 0 ? sx / sy : NaN;
  }
  return out as { slope_s: number; aniso_s: number; slope_N: number; aniso_N: number };
}

// ------------------------------------------------------------------ S3

export function defaultLags(a: Map2): number[] {
  const top = Math.min(a.nx, a.ny) / 4, lags: number[] = [];
  for (let i = 2; i < 40; i++) if (2 ** (i / 2) <= top) lags.push(2 ** (i / 2));
  return lags;
}

/** S3: Ossenkopf+2008 Mexican-hat Δ-variance of ln N (unmasked twin). */
export function deltaVariance(a: Map2, lags = defaultLags(a), ratio = 1.5) {
  const s = logField(a), w: Map2 = { ...a, data: new Float64Array(a.data.length).fill(1) };
  const dvar = lags.map(L => {
    const wc = convZero(w, L / 2), wa = convZero(w, ratio * L / 2);
    const fc = convZero(s, L / 2), fa = convZero(s, ratio * L / 2);
    let num = 0, den = 0;
    for (let i = 0; i < s.data.length; i++) {
      if (!(wc.data[i]! > 1e-6 && wa.data[i]! > 1e-6)) continue;
      const d = fc.data[i]! / wc.data[i]! - fa.data[i]! / wa.data[i]!;
      const wt = wc.data[i]! * wa.data[i]!;
      num += wt * d * d; den += wt;
    }
    return num / den;
  });
  let peak = 0;
  for (let i = 1; i < dvar.length; i++) if (dvar[i]! > dvar[peak]!) peak = i;
  return { lags, dvar, slope: fitSlope(lags, dvar), peak_lag: lags[peak]! };
}

// ------------------------------------------------------------------ S5

export const NU = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2];

function standardised(f: Map2): Map2 {
  const m = mean(f.data), sd = std(f.data);
  return { ...f, data: Float64Array.from(f.data, v => (v - m) / sd) };
}

/** S5: area, boundary and Gray quad-count Euler characteristic of {u >= nu} per pixel. */
export function minkowski(a: Map2, sigma = 1) {
  const u = standardised(smooth(logField(a), sigma));
  const { nx, ny, data } = u, N = nx * ny;
  let gx = 0, gy = 0;
  for (let y = 0; y < ny; y++) for (let x = 1; x < nx - 1; x++) gx += (data[y * nx + x + 1]! - data[y * nx + x - 1]!) ** 2;
  for (let y = 1; y < ny - 1; y++) for (let x = 0; x < nx; x++) gy += (data[(y + 1) * nx + x]! - data[(y - 1) * nx + x]!) ** 2;
  const lam = 0.5 * (gx / (ny * (nx - 2)) + gy / ((ny - 2) * nx)) / 4;
  const v0: number[] = [], v1: number[] = [], v2: number[] = [], vg: number[] = [];
  const inSet = (x: number, y: number, t: number) => x >= 0 && y >= 0 && x < nx && y < ny && data[y * nx + x]! >= t;
  for (const t of NU) {
    let F = 0, per = 0, q1 = 0, q3 = 0;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const e = inSet(x, y, t);
      if (e) F++;
      if (x > 0 && e !== inSet(x - 1, y, t)) per++;
      if (y > 0 && e !== inSet(x, y - 1, t)) per++;
    }
    for (let y = -1; y < ny; y++) for (let x = -1; x < nx; x++) {
      const q = +inSet(x, y, t) + +inSet(x + 1, y, t) + +inSet(x, y + 1, t) + +inSet(x + 1, y + 1, t);
      if (q === 1) q1++; else if (q === 3) q3++;
    }
    v0.push(F / N); v1.push(per / (4 * N)); v2.push((q1 - q3) / 4 / N);
    vg.push(lam / (2 * Math.PI) ** 1.5 * t * Math.exp(-t * t / 2));
  }
  const i1 = NU.indexOf(-1), j1 = NU.indexOf(1), amp = Math.abs(v2[i1]!) + Math.abs(v2[j1]!);
  const gmax = Math.max(1e-30, ...vg.map(Math.abs));
  const dev = Math.sqrt(v2.reduce((p, v, i) => p + (v - vg[i]!) ** 2, 0) / v2.length) / gmax;
  return { nu: NU, v0, v1, v2, v2_gauss: vg, lam, v2_asym: amp > 0 ? (v2[i1]! + v2[j1]!) / amp : 0, v2_dev: dev };
}

// ------------------------------------------------------------------ labels

/** Connected components (4 or 8 neighbours), scanning in raster order like scipy.ndimage.label. */
export function label(mask: Uint8Array, nx: number, ny: number, eight: boolean) {
  const lab = new Int32Array(nx * ny);
  let n = 0;
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || lab[i]) continue;
    lab[i] = ++n; stack.push(i);
    while (stack.length) {
      const p = stack.pop()!, x = p % nx, y = (p - x) / nx;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (!eight && dx && dy)) continue;
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
        const q = yy * nx + xx;
        if (mask[q] && !lab[q]) { lab[q] = n; stack.push(q); }
      }
    }
  }
  return { lab, n };
}

// ------------------------------------------------------------------ S6

/** S6: Hessian ridges of smoothed ln N; ridge angle relative to refDeg (mod 180). */
export function orientation(a: Map2, sigma = 2, refDeg = 0, k = 1) {
  const g = smooth(logField(a), sigma), { nx, ny, data } = g, N = nx * ny;
  const at = (x: number, y: number) => data[y * nx + x]!;
  const l1 = new Float64Array(N), th = new Float64Array(N), inner: number[] = [];
  for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const hxx = at(x + 1, y) - 2 * at(x, y) + at(x - 1, y);
    const hyy = at(x, y + 1) - 2 * at(x, y) + at(x, y - 1);
    const hxy = (at(x + 1, y + 1) - at(x - 1, y + 1) - at(x + 1, y - 1) + at(x - 1, y - 1)) / 4;
    const i = y * nx + x;
    l1[i] = (hxx + hyy) / 2 - Math.sqrt(((hxx - hyy) / 2) ** 2 + hxy ** 2);
    const t = 0.5 * Math.atan2(2 * hxy, hxx - hyy) - refDeg * Math.PI / 180;
    th[i] = (((t + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI - Math.PI / 2;
    inner.push(i);
  }
  const thr = k * std(inner.map(i => l1[i]!)), gmed = median(inner.map(i => data[i]!));
  const ridge = new Uint8Array(N);
  let n = 0, par = 0, perp = 0, c = 0, s = 0;
  for (const i of inner) {
    if (!(l1[i]! < -thr && data[i]! > gmed)) continue;
    ridge[i] = 1; n++;
    const t = th[i]!;
    if (Math.abs(t) < Math.PI / 8) par++;
    if (Math.abs(t) > 3 * Math.PI / 8) perp++;
    c += Math.cos(2 * t); s += Math.sin(2 * t);
  }
  if (n) { c /= n; s /= n; }
  const nseg = label(ridge, nx, ny, true).n;
  return {
    ridge_frac: n / N, xi: par + perp ? (par - perp) / (par + perp) : 0, r2: Math.hypot(c, s),
    mean_angle_deg: 0.5 * Math.atan2(s, c) * 180 / Math.PI,
    segments_per_1e4: 1e4 * nseg / N, mean_segment_px: nseg ? n / nseg : 0,
  };
}

// ------------------------------------------------------------------ S8

/** S8: closed cavities of smoothed ln N with a two-pixel rim brighter by rimMin. */
export function holes(a: Map2, nu = -1, sigma = 1, minArea = 4, rimMin = 0.5) {
  const z = standardised(smooth(logField(a), sigma)), { nx, ny, data } = z, N = nx * ny;
  const { lab, n } = label(Uint8Array.from(data, v => +(v < nu)), nx, ny, false);
  const edge = new Set<number>();
  for (let x = 0; x < nx; x++) { edge.add(lab[x]!); edge.add(lab[(ny - 1) * nx + x]!); }
  for (let y = 0; y < ny; y++) { edge.add(lab[y * nx]!); edge.add(lab[y * nx + nx - 1]!); }
  const members: number[][] = Array.from({ length: n + 1 }, () => []);
  for (let i = 0; i < N; i++) if (lab[i]) members[lab[i]!]!.push(i);
  const radii: number[] = [], rims: number[] = [];
  let area = 0;
  for (let id = 1; id <= n; id++) {
    const px = members[id]!;
    if (edge.has(id) || px.length < minArea) continue;
    let front = new Set(px);
    const hole = new Set(px), ring = new Set<number>();
    for (let it = 0; it < 2; it++) {
      const next = new Set<number>();
      for (const p of front) {
        const x = p % nx, y = (p - x) / nx;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
          const q = yy * nx + xx;
          if (!hole.has(q) && !ring.has(q)) { ring.add(q); next.add(q); }
        }
      }
      front = next;
    }
    const rim = mean([...ring].map(i => data[i]!)) - mean(px.map(i => data[i]!));
    if (rim < rimMin) continue;
    radii.push(Math.sqrt(px.length / Math.PI)); rims.push(rim); area += px.length;
  }
  let slope = NaN;
  if (radii.length >= 5) {
    const rmin = Math.min(...radii), l = radii.reduce((p, r) => p + Math.log(r / rmin), 0);
    if (l > 0) slope = -(1 + radii.length / l);
  }
  return {
    count_per_1e4: 1e4 * radii.length / N, porosity: area / N, median_r_px: radii.length ? median(radii) : 0,
    rim_contrast: rims.length ? median(rims) : 0, size_slope: slope, n: radii.length,
  };
}
