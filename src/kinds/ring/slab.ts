/** Light in a flat layer that scatters evenly in all directions: the part of a ring's light that went from stone to stone. A port of slab.py on cloud/ringed-giants: the integral equation for the source is solved as it stands, so it is exact for that layer up to the quadrature. */

/** Exponential integral of the first order, for x > 0. */
export function e1(x: number): number {
  if (x <= 1) { let s = -0.57721566490153286 - Math.log(x), t = 1; for (let k = 1; k < 30; k++) { t *= -x / k; s -= t / k; if (Math.abs(t) < 1e-17) break; } return s; }
  if (x > 700) return 0;
  let b = x + 1, c = 1e300, d = 1 / b, h = d;
  for (let k = 1; k < 200; k++) { const a = -k * k; b += 2; d = 1 / (a * d + b); c = b + a / c; const y = c * d; h *= y; if (Math.abs(y - 1) < 1e-15) break; }
  return h * Math.exp(-x);
}
const e2 = (x: number) => x === 0 ? 1 : Math.exp(-x) - x * e1(x);

/** A layer's sources beyond the first order: `J[w][cell]` for a star at cosine mu0, and the cells' edges. */
interface Layer { tau: number; edges: Float64Array; J: Float64Array[] }
function layer(tau: number, mu0: number, w: readonly number[], n: number): Layer {
  // Cells crowd to both faces; their means of the kernel are exact.
  const edges = Float64Array.from({ length: n + 1 }, (_, i) => .5 * (1 - Math.cos(Math.PI * i / n)) * tau), mid = Array.from({ length: n }, (_, i) => .5 * (edges[i + 1]! + edges[i]!)), K = new Float64Array(n * n), first = mid.map(m => Math.exp(-m / mu0) / 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = e2(Math.abs(mid[i]! - edges[j]!)), b = e2(Math.abs(edges[j + 1]! - mid[i]!)); K[i * n + j] = (i === j ? 2 - a - b : Math.abs(a - b)) / 2; }
  return { tau, edges, J: w.map(wi => {
    const A = new Float64Array(n * n), x = Float64Array.from(first, s => wi * s);
    for (let i = 0; i < n * n; i++) A[i] = -wi * K[i]!;
    for (let i = 0; i < n; i++) A[i * n + i]! += 1;
    // The matrix has a heavy diagonal: no row need change places.
    for (let k = 0; k < n; k++) for (let i = k + 1; i < n; i++) { const f = A[i * n + k]! / A[k * n + k]!; if (f === 0) continue; for (let j = k; j < n; j++) A[i * n + j]! -= f * A[k * n + j]!; x[i]! -= f * x[k]!; }
    for (let k = n - 1; k >= 0; k--) { let s = x[k]!; for (let j = k + 1; j < n; j++) s -= A[k * n + j]! * x[j]!; x[k] = s / A[k * n + k]!; }
    return x.map((v, i) => v - wi * first[i]!);
  }) };
}
/** Radiance over (light on a face square to the star, by pi) that leaves at cosine mu from the lit face (0) or the other (1), all orders less the first. */
function leaves({ tau, edges, J }: Layer, w: number, mu: number, face: 0 | 1): number {
  let s = 0; const x = J[w]!;
  for (let i = 0; i < x.length; i++) s += x[i]! * (face ? Math.exp(-(tau - edges[i + 1]!) / mu) - Math.exp(-(tau - edges[i]!) / mu) : Math.exp(-edges[i]! / mu) - Math.exp(-edges[i + 1]! / mu));
  return s;
}
/** First order: radiance over the same = albedo x phase law / 4 x this. */
export function first(tau: number, mu0: number, mu: number, same: boolean): number {
  if (same) return mu0 / (mu + mu0) * -Math.expm1(-tau * (1 / mu + 1 / mu0));
  const x = tau * (1 / mu0 - 1 / mu);
  return tau / mu * Math.exp(-Math.min(tau / mu, 600)) * (Math.abs(x) < 1e-6 ? 1 - x / 2 : -Math.expm1(-Math.max(x, -600)) / x);
}
export const TAUS = [1e-4, .02, .05, .1, .2, .35, .5, .75, 1, 1.4, 2, 3, 4.5, 7, 12] as const, WS = [0, .1, .25, .4, .55, .7, .82, .92] as const;
/** The layers for one height of the star. */
export function* slabs(mu0: number, n = 48): Generator<void, Layer[]> { const out: Layer[] = []; for (const t of TAUS) { out.push(layer(t, mu0, WS, n)); yield; } return out; }
/** By depth and albedo, `TAUS` by `WS`, for one height of the eye and one face. */
export const laterOrders = (all: readonly Layer[], mu: number, face: 0 | 1): Float64Array => Float64Array.from(all.flatMap(l => WS.map((_, w) => leaves(l, w, mu, face))));
export type Slabs = Layer[];
