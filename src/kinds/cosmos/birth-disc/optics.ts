import { astronomicalUnitM, solarRadiusM } from '../../../core/physics/constants';
// source: discs-systems/dust.py, planet-discs-3/light.py (Draine R_V 5.5, Mie)
import table from '../../../core/physics/light/dust/grain-optics.json';
import { RIM_K, type Rim } from '../../../universe/births/grains';
import { radiance } from '../../../core/physics/light/planck';

const ROW = 2, LAM = table.lambdaUm as number[];
const KV_SMALL = (table.cExtVPerH as number[])[ROW]! * (table.gasToDust as number[])[ROW]! / (1.4 * 1.6735e-24);
const NK = [[.10, 1.55, .25], [.30, 1.62, .09], [.55, 1.65, .06], [1, 1.66, .05], [2.2, 1.70, .045], [3.1, 1.70, .18], [5, 1.72, .06], [8, 1.52, .12], [10, 1.65, .42], [13, 1.72, .25], [20, 1.95, .45], [30, 2.10, .45], [45, 2.35, .60], [70, 2.40, .35],
  [100, 2.40, .25], [200, 2.35, .12], [500, 2.30, .045], [1000, 2.30, .020], [3000, 2.30, .010], [10000, 2.30, .006]] as const;
const RHO = 1.675;
function interp(x: number, xs: readonly number[], ys: readonly number[]): number {
  if (x <= xs[0]!) return ys[0]!;
  const i = xs.findIndex(v => v >= x);
  if (i < 0) return ys[ys.length - 1]!;
  return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
}
type C = readonly [number, number];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]], sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]], scale = (a: C, k: number): C => [a[0] * k, a[1] * k];
const div = (a: C, b: C): C => { const q = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q]; }, size2 = (a: C) => a[0] * a[0] + a[1] * a[1];
export function mie(x: number, n: number, k: number): [number, number, number] {
  const m: C = [n, k], mx = scale(m, x), stop = Math.trunc(x + 4 * x ** (1 / 3) + 2), nmx = Math.trunc(Math.max(stop, Math.hypot(...mx)) + 16), d: C[] = Array.from({ length: nmx + 2 }, () => [0, 0]);
  for (let i = nmx; i > 0; i--) d[i - 1] = sub(div([i, 0], mx), div([1, 0], add(d[i]!, div([i, 0], mx))));
  let p0 = Math.cos(x), p1 = Math.sin(x), c0 = -Math.sin(x), c1 = Math.cos(x), qs = 0, qe = 0, g = 0, a0: C = [0, 0], b0: C = [0, 0], xi1: C = [p1, -c1];
  for (let i = 1; i <= stop; i++) {
    const p = (2 * i - 1) * p1 / x - p0, c = (2 * i - 1) * c1 / x - c0, xi: C = [p, -c];
    let t = add(div(d[i]!, m), [i / x, 0]); const a = div(sub(scale(t, p), [p1, 0]), sub(mul(t, xi), xi1));
    t = add(mul(d[i]!, m), [i / x, 0]); const b = div(sub(scale(t, p), [p1, 0]), sub(mul(t, xi), xi1)), re = (u: C, v: C) => u[0] * v[0] + u[1] * v[1];
    qs += (2 * i + 1) * (size2(a) + size2(b)); qe += (2 * i + 1) * (a[0] + b[0]); g += (2 * i + 1) / (i * (i + 1)) * re(a, b);
    if (i > 1) g += (i - 1) * (i + 1) / i * (re(a0, a) + re(b0, b));
    a0 = a; b0 = b; p0 = p1; p1 = p; c0 = c1; c1 = c; xi1 = xi;
  }
  qs *= 2 / x ** 2; qe *= 2 / x ** 2;
  return [qe, qs, 4 / x ** 2 * g / Math.max(qs, 1e-300)];
}
export type Grains = readonly [abs: number, sca: number, g: number];
export function sizes(um: number, aMax: number, aMin = .05, q = 3.5): Grains {
  const count = Math.max(Math.trunc(26 * Math.log10(aMax / aMin)), 24), step = Math.log(aMax / aMin) / (count - 1), u = Math.log(um), x = NK.map(r => Math.log(r[0]));
  const n = interp(u, x, NK.map(r => r[1])), k = Math.exp(interp(u, x, NK.map(r => Math.log(r[2])))), sum = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    const a = aMin * Math.exp(step * i), w = a ** (1 - q) * a * (i === 0 || i === count - 1 ? .5 : 1) * step, [e, s, g] = mie(Math.min(2 * Math.PI * a / um, 3000), n, k), area = Math.PI * a ** 2 * w;
    sum[0]! += area * (e - s); sum[1]! += area * s; sum[2]! += area * s * g; sum[3]! += 4 / 3 * Math.PI * RHO * a ** 3 * w * 1e-4;
  }
  return [sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[1]!];
}
export function small(um: number): Grains {
  const x = LAM.map(Math.log), u = Math.log(um), row = (t: unknown) => (t as number[][])[ROW]!, last = LAM[LAM.length - 1]!;
  let k = Math.exp(interp(u, x, row(table.kRel).map(Math.log))) * KV_SMALL;
  if (um > last) k *= (um / last) ** -2;
  const w = interp(u, x, row(table.albedo));
  return [k * (1 - w), k * w, interp(u, x, row(table.g))];
}
const kept = new Map<number, readonly [Grains, Grains]>();
export function optics(um: number): readonly [Grains, Grains] {
  let o = kept.get(um);
  if (!o) { if (kept.size > 64) kept.clear(); kept.set(um, o = [small(um), sizes(um, 6, .4)]); }
  return o;
}
// source: photoreal/tools/objects/planet-discs-2/sand.py (view), grains from six microns up: what they take of a ray, and how much less than a black body they shine, as they scatter too (Miyake & Nakagawa 1993)
const sands = new Map<string, readonly [takes: number, shines: number]>();
export function sand(um: number, mostMm: number): readonly [takes: number, shines: number] {
  const key = um + '/' + mostMm;
  let o = sands.get(key);
  if (!o) { if (sands.size > 64) sands.clear(); const [a, s, g] = sizes(um, Math.max(mostMm * 1000, 7), 6), root = Math.sqrt(a / (a + s * (1 - g))); sands.set(key, o = [a, 2 * root / (1 + root)]); }
  return o;
}
const RSUN_AU = solarRadiusM / astronomicalUnitM, over = (T: number, um: number) => radiance(T, um) / radiance(5772, um);
const shone = (kelvin: number, lum: number, um: number) => over(kelvin, um) * lum * (5772 / kelvin) ** 4 * (RSUN_AU / 2) ** 2;
/** The light of a star as its disc gets it, with what the hot rim sends on. */
export function starSpec({ lum, teff, rim }: { lum: number; teff: number; rim?: Pick<Rim, 'share'> }, um: readonly number[]): number[] {
  const again = rimSpec(lum, rim?.share ?? 0, um);
  return um.map((u, i) => shone(teff, lum, u) + again[i]!);
}
export const rimSpec = (lum: number, share: number, um: readonly number[]): number[] => um.map(u => shone(RIM_K, share * lum, u));
