/**
 * Face-on light of a stellar bar: a Sersic profile on generalised ellipses,
 *   xi = (|u|^c + |v/q|^c)^(1/c),  S(xi) = exp(-k xi^(1/n)) - exp(-k) inside xi = 1,
 * u along and v across the bar in units of its half length.
 *
 * Gadotti 2011 (arXiv:1003.1719), image fits of 291 barred galaxies at z = .02 to .07, fig. 1: medians n = .72,
 * c = 2.7, ellipticity .63 (q = .37). k puts half of the light inside .41 of the half length: his half-light radii
 * peak near .6 disc scale lengths and the bar lengths have median 1.5 (figs. 1 and 2). The subtracted constant is
 * 5 % of the centre and takes the light to nothing at the end. The bar of engine/volume/shaders/stellar-field.wgsl
 * holds the same numbers.
 */
export const BAR_N = .72, BAR_C = 2.7, BAR_K = 2.904;
/** Axis ratio b/a of a bar without a measured one. */
export const BAR_Q = .37;
/** Integral of S over the plane for q = 1 and unit half length. */
export const BAR_AREA = .65276;

/** Light at (u, v), over the light at the centre. */
export function barShape(u: number, v: number, q: number): number {
  const s = Math.abs(u) ** BAR_C + Math.abs(v / q) ** BAR_C;
  return s < 1 ? (Math.exp(-BAR_K * s ** (1 / (BAR_C * BAR_N))) - Math.exp(-BAR_K)) / (1 - Math.exp(-BAR_K)) : 0;
}

/** Share of the light outside the bulge that a bar of strength `bar` (0 to 1) holds, or the measured one. */
export function barShare(bar: number, bulge: number, measured?: number): number {
  if (measured != null) return Math.min(Math.max(measured, 0), 1);
  const v = Math.min(Math.max(bar, 0), 1), ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return v * (.37 - .10 * v + .10 * ramp(.1, .9, v)) * (1 - ramp(.78, .96, bulge));
}

/** Quantiles of a density on 0 to 1, by the midpoint rule on `n` cells. */
function quantiles(density: (x: number) => number, n = 4096, out = 512): Float64Array {
  const sum = new Float64Array(n + 1), q = new Float64Array(out + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i]! + density((i + .5) / n);
  for (let j = 0, i = 0; j <= out; j++) {
    const t = sum[n]! * j / out;
    while (i < n - 1 && sum[i + 1]! < t) i++;
    q[j] = (i + Math.min(1, (t - sum[i]!) / (sum[i + 1]! - sum[i]!))) / n;
  }
  return q;
}
const RADIUS = quantiles(x => x * (Math.exp(-BAR_K * x ** (1 / BAR_N)) - Math.exp(-BAR_K)));
// On one curve the area per angle goes as (cos sin)^(2/c - 1) with u = cos^(2/c): this is a quarter of it, in units of
// a right angle.
const ANGLE = quantiles(x => (Math.cos(x * Math.PI / 2) * Math.sin(x * Math.PI / 2)) ** (2 / BAR_C - 1));
const at = (t: Float64Array, p: number) => {
  const x = Math.min(Math.max(p, 0), 1) * (t.length - 1), i = Math.min(Math.floor(x), t.length - 2);
  return t[i]! + (x - i) * (t[i + 1]! - t[i]!);
};

/** The point (u, v) of a bar for two uniform variates. */
export function barPoint(p: number, w: number, q: number): [number, number] {
  const r = at(RADIUS, p), turn = 4 * (w - Math.floor(w)), quarter = Math.min(3, Math.floor(turn)), odd = quarter & 1;
  const a = at(ANGLE, odd ? 1 - (turn - quarter) : turn - quarter) * Math.PI / 2;
  const u = r * Math.cos(a) ** (2 / BAR_C), v = q * r * Math.sin(a) ** (2 / BAR_C);
  return [quarter === 1 || quarter === 2 ? -u : u, quarter > 1 ? -v : v];
}
