/**
 * Heat of a neutron star's crust over a field with many buried poles, and the line of heat a glitch leaves: by the rules of cloud/compact-look-2 (compact-look/star2.py `poles`, `heat_map`; star2.cpp `crust`), with draws of its own from the
 * star's seed. Heat runs along the field and hardly across it, so the crust is bright where the field stands upright and dark in lanes where it lies. The number kept is T^4 over that of the hottest upright places.
 */
import { bellDraw, draw } from '../../../core/chain';
import type { JobSource } from '../../../engine/jobs';
import type { Buried } from '../../../universe/systems/stars/compact';

type V = [number, number, number];
/** Rows and columns of the map: colatitude and longitude; four columns to a texel. */
export const CRUST = { rows: 512, columns: 1024 } as const;
export interface CrustAsk { seed: number; buried: Buried; /** Heat of a slip of the crust now, of the upright places' own. */ fault: number; rows: number }
export interface CrustMade { heat: Float32Array<ArrayBuffer> }
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sph = (colat: number, lon: number): V => [Math.sin(colat) * Math.cos(lon), Math.sin(colat) * Math.sin(lon), Math.cos(colat)];
/** Arcs, poles an arc, depth, half length, field at the surface over the two-poled one; and single ones (star2.py, the defaults of `poles`). */
const BELTS = [[14, 26, .16, .85, 1], [46, 18, .075, .42, .62], [170, 9, .032, .15, .34]] as const, LOOSE = [160, .06, .22] as const, DIP = .55;

/** Poles that belong together: how far round their middle any of their field is felt. x y z strength each. */
interface Group { middle: V; reach: number; poles: number[] }
/** The two poles of the whole star, long belts of poles of alternating sign that the drift in the crust has drawn out, each with its partner beside it, and single ones. */
export function buriedPoles(seed: number, lean: number, leanAt: number): Group[] {
  let n = 0; const bell = () => bellDraw(seed, 'crust.bell', n++), flat = (a: number, b: number) => a + (b - a) * draw(seed, 'crust.flat', n++), ball = (): V => [bell(), bell(), bell()], ax = sph(lean, leanAt), out: Group[] = [];
  out.push({ middle: ax, reach: 9, poles: [...ax.map(v => v * .08), DIP / .16, ...ax.map(v => -v * .08), -DIP / .16] });
  const even = (all: Group[], d: number, b: number) => { let sum = 0, many = 0, squares = 0; for (const g of all) for (let i = 3; i < g.poles.length; i += 4) { sum += g.poles[i]!; many++; } const mean = sum / many; for (const g of all) for (let i = 3; i < g.poles.length; i += 4) squares += (g.poles[i]! - mean) ** 2;
    const amp = b / Math.sqrt(squares / 8 / d ** 2); for (const g of all) for (let i = 3; i < g.poles.length; i += 4) g.poles[i] = (g.poles[i]! - mean) * amp; out.push(...all); };
  for (const [arcs, m, d, L, b] of BELTS) {
    const all: Group[] = [];
    for (let k = 0; k < arcs; k++) {
      const c = unit(ball()), g = cross(c, ball()), up = cross([0, 0, 1], c), e = unit([g[0] + .9 * up[0], g[1] + .9 * up[1], g[2] + .9 * up[2]]), f = cross(c, e), long = L * flat(.6, 1.4), s = [...Array(m).keys()].map(i => (2 * i / (m - 1) - 1) * long);
      let walk = 0; const way = s.map(() => walk += bell()), mean = way.reduce((a, x) => a + x, 0) / m, bow = .5 * bell(), wob = way.map((w, i) => (w - mean) * .28 * d + bow * s[i]! ** 2), strong = Math.exp(.45 * bell()), q = s.map((_, i) => strong * Math.cos(1.35 * (2 * i / (m - 1) - 1)) * (1 + .5 * bell())), poles: number[] = [];
      for (const sign of [1, -1]) s.forEach((u, i) => { const y = wob[i]! + sign * 1.15 * d, p = unit([0, 1, 2].map(j => c[j]! * Math.cos(u) + e[j]! * Math.sin(u) + f[j]! * y) as V), deep = 1 - d * flat(.85, 1.25); poles.push(p[0] * deep, p[1] * deep, p[2] * deep, sign * q[i]!); });
      all.push({ middle: c, reach: long + 14 * d, poles });
    }
    even(all, d, b);
  }
  even([...Array(LOOSE[0])].map(() => { const c = unit(ball()), deep = 1 - LOOSE[1]; return { middle: c, reach: 20 * LOOSE[1], poles: [c[0] * deep, c[1] * deep, c[2] * deep, bell()] }; }), LOOSE[1], LOOSE[2]);
  return out;
}
/** A Gaussian over a line of numbers; `wrap`: its ends meet. */
function smear(x: Float32Array, from: number, step: number, n: number, sigma: number, wrap: boolean, line: Float64Array): void {
  if (sigma < .15) return; const r = Math.min(Math.ceil(4 * sigma), wrap ? Math.floor(n / 2) : n), w = Array.from({ length: r + 1 }, (_, i) => Math.exp(-.5 * (i / sigma) ** 2)), sum = w.reduce((a, v, i) => a + (i ? 2 : 1) * v, 0);
  for (let i = 0; i < n; i++) line[i] = x[from + i * step]!;
  for (let i = 0; i < n; i++) { let t = w[0]! * line[i]!; for (let k = 1; k <= r; k++) { const a = i - k, b = i + k; t += w[k]! * (wrap ? line[(a + n) % n]! + line[b % n]! : line[Math.max(a, 0)]! + line[Math.min(b, n - 1)]!); } x[from + i * step] = t / sum; }
}
/** Heat leaks sideways through the outer crust: a blur over `s` radians, wider in longitude toward the poles. */
function spread(x: Float32Array, rows: number, columns: number, s: number): Float32Array {
  const y = x.slice(), line = new Float64Array(Math.max(rows, columns));
  for (let j = 0; j < rows; j++) smear(y, j * columns, 1, columns, Math.min(s / Math.max(Math.sin(Math.PI * (j + .5) / rows), .02) * columns / (2 * Math.PI), columns / 6), true, line);
  for (let i = 0; i < columns; i++) smear(y, i, columns, rows, s * rows / Math.PI, false, line);
  return y;
}
export function heatOf(r: CrustAsk): Float32Array<ArrayBuffer> {
  const { rows, buried } = r, columns = 2 * rows, x = new Float32Array(rows * columns), groups = buriedPoles(r.seed, buried.lean, buried.leanAt), up = new Float32Array(rows * columns), b2 = new Float32Array(rows * columns); let mean = 0;
  const n = (j: number, i: number): V => sph(Math.PI * (j + .5) / rows, 2 * Math.PI * (i + .5) / columns), list = groups.map(g => ({ p: Float64Array.from(g.poles), m: g.middle, c: g.reach >= Math.PI ? -2 : Math.cos(g.reach) }));
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const [a, b, c] = n(j, i); let u = 0, v = 0, w = 0;
    // The field of a belt falls fast, since its poles come in pairs: beyond its reach it is left out.
    for (const g of list) { if (a * g.m[0] + b * g.m[1] + c * g.m[2] < g.c) continue; const p = g.p; for (let k = 0; k < p.length; k += 4) { const dx = a - p[k]!, dy = b - p[k + 1]!, dz = c - p[k + 2]!, d = dx * dx + dy * dy + dz * dz, q = p[k + 3]! / (d * Math.sqrt(d)); u += q * dx; v += q * dy; w += q * dz; } }
    const br = u * a + v * b + w * c, all = u * u + v * v + w * w; up[j * columns + i] = br * br / all; b2[j * columns + i] = all; mean += all;
  }
  mean /= rows * columns; const from = sph(...buried.slip[0]), m = unit(cross(from, sph(...buried.slip[1]))), side = cross(m, from), dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const at = j * columns + i, c2 = up[at]!; x[at] = (c2 + buried.floor ** 4 * (1 - c2)) * Math.min(5, Math.max(.15, Math.sqrt(b2[at]! / mean))) ** .45;
    // The crust slips along one long line, and the heat of the slip comes up through it: first over the line, later beside it.
    if (r.fault > 0) { const p = n(j, i), along = Math.atan2(dot(p, side), dot(p, from)), w = dot(p, m) + .018 * Math.sin(9 * along) + .009 * Math.sin(23 * along + 1), e = 1 / (1 + Math.exp(-(along + .1) / .05)) / (1 + Math.exp((along - 1.35) / .07)); x[at]! += r.fault * e * (Math.exp(-((w / .016) ** 2)) + .3 * Math.exp(-((w / .055) ** 2))) * (.55 + .45 * c2); }
  }
  const near = spread(x, rows, columns, .007), wide = spread(x, rows, columns, .0224); for (let i = 0; i < x.length; i++) x[i] = .75 * near[i]! + .25 * wide[i]!;
  return x;
}
export const makeCrust = (r: CrustAsk): CrustMade => ({ heat: heatOf(r) });
export const crustJobs: JobSource & { jobs: { heat: { estimateMs: number; keep: string; run(r: CrustAsk): CrustMade } } } = { id: 'crust', jobs: { heat: { estimateMs: 6000, keep: 'crust-1', run: makeCrust } } };
