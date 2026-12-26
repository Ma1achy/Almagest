// Ground that eruptions build and water takes away again, in turns. Map scale, CPU, from a seed.
//   lava      makers/land/planet-lava/land.ts   (lobes that pass on what they cannot hold)
//   rivers    planet-land/solve.ts  (stream power with deposition, slopes that fail)
//   ash, crater, collapse, caldera, avalanche: here.
import { Solver, regular } from '../planet-land/solve.ts';
import { erupt, type Land } from '../planet-lava/land.ts';
import { fbm, mix, n3, rnd, sat, shared, smooth } from '../planet-lava/fast.ts';
import { MAT, NOWATER, type Patch, cellOf, each } from './page.ts';

export const REPOSE = 0.65;                       // tangent of 33 degrees; hardly changes with gravity
/** Let water work for a time `t` in units of 1/K, K the softness of ordinary rock (about 1 Myr for lava, 0.1 Myr for loose ash; m = 0.45).
 *  soft: per cell, over ordinary rock. What is cut away is carried and dropped where the ground flattens. */
export function rivers(p: Patch, t: number, steps: number, o: { soft?: (q: number) => number; run?: number; G?: number; limit?: number | ((q: number) => number); creep?: number; silt?: number; hold?: (q: number) => boolean; base?: number; mark?: boolean; soften?: number; rough?: number; bed?: (h: number, q: number) => number; cliff?: (h: number, q: number) => number } = {}): void {
  const n = p.n, c = p.size / n, N = n * n, h = Float64Array.from(p.h), fix = new Uint8Array(N), K = new Float32Array(N), run = new Float32Array(N).fill(c * c * (o.run ?? 1)), limit = new Float32Array(N), kappa = o.creep ? new Float32Array(N).fill(o.creep) : null;
  for (let q = 0; q < N; q++) { const i = q % n, j = (q / n) | 0; fix[q] = !i || !j || i === n - 1 || j === n - 1 || o.hold?.(q) || (o.base !== undefined && h[q]! < o.base) ? 1 : 0; K[q] = (o.soft ? o.soft(q) : 1) * Math.exp((o.rough ?? 0.5) * fbm(i, j, 3.3, 14, 4, 0.6, 1)); limit[q] = (typeof o.limit === 'function' ? o.limit(q) : o.limit ?? 0.75) * (1 + 0.25 * fbm(i, j, 9.1, 9, 3, 0.6, 1)); }
  const S = new Solver(regular(n, n, (a, b) => c * Math.hypot(a, b)), { h, U: new Float32Array(N), K, run, kappa, limit, fix, ...(o.bed ? { bed: (i: number, z: number) => o.bed!(z, i) } : {}) }, 5, o.G ?? 0.8); S.roof = 1e9; if (o.base !== undefined) S.base = o.base;
  const load = new Float64Array(N), old = new Float64Array(N), dt = t / steps, h0 = o.mark ? h.slice() : null;
  for (let k = 0; k < steps; k++) {
    old.set(h); if (o.cliff) for (let q = 0; q < N; q++) limit[q] = o.cliff(h[q]!, q); if (kappa) S.creep(dt); S.salt = 5 + 97 * (k >> 2); S.route(); S.gather(null, load); const drop = S.Q, dep = new Float64Array(N); for (let q = 0; q < N; q++) dep[q] = (o.G ?? 0.8) * drop[q]! / S.A[q]!;
    S.erode(dt, o.silt ?? 0.2);
    // sediment spreads: a cell that rose may not stand above the mean of its neighbours, or every river would build a wall one cell wide
    for (let q = n; q < N - n; q++) if (!fix[q] && h[q]! > old[q]!) { const m = (h[q - 1]! + h[q + 1]! + h[q - n]! + h[q + n]! + h[q - n - 1]! + h[q - n + 1]! + h[q + n - 1]! + h[q + n + 1]!) / 8 + 0.01 * c; if (h[q]! > m) h[q] = Math.max(old[q]!, m); }
    for (let q = 0; q < N; q++) load[q] = fix[q] ? 0 : Math.max(0, (old[q]! - h[q]!) / dt + dep[q]!) * run[q]!;
  }
  if (o.soften) S.soften(o.soften, 10);
  for (let q = 0; q < N; q++) { p.h[q] = h[q]!; if (h0 && !fix[q]) { const d = h[q]! - h0[q]!; if (d > 3 && p.id[q]! < 0) p.mat[q] = MAT.gravel; } }
  area = S.A;
}
/** Water gathered at each cell by the last call of `rivers`, m2. */
export let area: Float64Array = new Float64Array(0);

export interface Flow { x: number; y: number; volume: number; hold: number; line?: [number, number]; pulses?: number }
let nextId = 1; export const resetIds = (k = 1) => { nextId = k; };
/** One lava flow over the page. hold: thickness kept on a 0.05 slope, m (basalt 1 to 5, andesite 15 to 50, at Earth's gravity; it goes as yield stress / (density g)). */
export function lava(p: Patch, f: Flow, mat: number = MAT.lava): number {
  const N = p.n * p.n, L: Land = { n: p.n, size: p.size, h: p.h, id: shared(N).fill(-1), thick: shared(N), s: shared(N), dx: shared(N), dy: shared(N), flux: shared(N) }, id = nextId++;
  erupt(L, { ...f, id }, f.pulses ?? 40);
  for (let q = 0; q < N; q++) if (L.id[q] === id) { p.id[q] = id; p.mat[q] = mat; p.thick[q] = L.thick[q]!; p.ash[q] = 0; p.age[q] = 0; p.tint[q] = 0; p.dx[q] = L.dx[q]!; p.dy[q] = L.dy[q]!; } return id;
}
/** Ash fall: exponential thinning about a vent, longer downwind. t0 thickness at the vent, L its thinning length (Pyle 1989 half distance / ln 2). */
export function ashfall(p: Patch, x0: number, y0: number, t0: number, L: number, wind: [number, number], mat: number = MAT.ash, patchy = 0.12): void {
  const w = Math.hypot(...wind), ux = w ? wind[0] / w : 1, uy = w ? wind[1] / w : 0, k = Math.min(0.75, w / 14);
  each(p, (x, y, q) => { const X = x - x0, Y = y - y0, r = Math.hypot(X, Y), a = X * ux + Y * uy, d = (r - k * a) / (1 - k * k) ** 0.5, t = t0 * Math.exp(-d / L) * (1 + patchy * fbm(x, y, 4, L * 1.5, 4, 0.55, p.size / p.n)); if (t < 0.02) return; p.h[q]! += t; p.ash[q]! += t; if (t > 1.5 * Math.exp(2.6 * fbm(x, y, 14, 700, 7, 0.65, p.size / p.n))) { p.mat[q] = mat; p.id[q] = -1; p.age[q] = 0; } });
}
/** Ground pulled down to a bowl of radius r and depth d below the lowest part of its rim; wall slope from the rock. Rim wavers and is notched. */
export function crater(p: Patch, x0: number, y0: number, r: number, depth: number, o: { floor?: number; wall?: number; seed?: number; wav?: number; flat?: number } = {}): number {
  let lo = 1e9; for (let a = 0; a < 40; a++) { const q = cellOf(p, x0 + r * Math.cos(a * 0.157), y0 + r * Math.sin(a * 0.157)); lo = Math.min(lo, p.h[q]!); } const s = o.seed ?? 3, wall = o.wall ?? 0.8, fl = lo - depth;
  each(p, (x, y, q) => { const X = x - x0, Y = y - y0, d = Math.hypot(X, Y); if (d > r * 1.9) return; const a = Math.atan2(Y, X), w = r * (1 + (o.wav ?? 0.09) * (n3(Math.cos(a) * 1.4, Math.sin(a) * 1.4, s) + 0.6 * n3(Math.cos(a) * 4, Math.sin(a) * 4, s + 5))), gul = 0.05 * r * n3(Math.cos(a) * 11, Math.sin(a) * 11, s + 9);
    const z = fl + Math.max(0, d - w * (o.flat ?? 0.35) + gul) * (0.18 + wall * smooth(w * (o.flat ?? 0.35), w * 0.8, d)) + 0.03 * depth * fbm(x, y, s, r * 0.4, 5, 0.55, p.size / p.n); if (z < p.h[q]!) { const cut = p.h[q]! - z; p.h[q] = z; if (cut > 3) { p.mat[q] = MAT.tuff; p.id[q] = -1; p.ash[q] = 0; p.age[q] = 1; } } });
  return fl;
}
/** Fill hollows inside a circle with water up to a level. */
export function pond(p: Patch, x0: number, y0: number, r: number, level: number): void {
  const seen = new Uint8Array(p.n * p.n), st = [cellOf(p, x0, y0)], c = p.size / p.n; while (st.length) { const q = st.pop()!; if (seen[q]) continue; seen[q] = 1; const i = q % p.n, j = (q / p.n) | 0; if (p.h[q]! >= level || Math.hypot((i + 0.5) * c - p.size / 2 - x0, (j + 0.5) * c - p.size / 2 - y0) > r) continue; p.water[q] = level; if (i > 0) st.push(q - 1); if (i < p.n - 1) st.push(q + 1); if (j > 0) st.push(q - p.n); if (j < p.n - 1) st.push(q + p.n); }
  // the level also covers a rim of cells, so the drawn shore is where ground meets water, not a cell edge
  for (let k = 0; k < 3; k++) { const w = p.water.slice(); for (let q = p.n; q < w.length - p.n; q++) if (w[q]! < NOWATER / 2) { const v = Math.max(w[q - 1]!, w[q + 1]!, w[q - p.n]!, w[q + p.n]!); if (v > NOWATER / 2) p.water[q] = v; } }
}
/** Share of the sky seen from each cell, rows j0..j1. */
export function openRows(a: { p: Patch }, j0: number, j1: number): void {
  const { p } = a, { n, h } = p, c = p.size / n; for (let j = j0; j < j1; j++) for (let i = 0; i < n; i++) { const q = j * n + i, z = h[q]!; let s = 0; for (let k = 0; k < 12; k++) { const t = (k + rnd(i & 3, j & 3, 1)) * 0.5236, X = Math.cos(t), Y = Math.sin(t); let hi = 0; for (let r = 1.5; r < n / 3; r *= 1.55) { const x = Math.round(i + X * r), y = Math.round(j + Y * r); if (x < 0 || y < 0 || x >= n || y >= n) break; const b = (h[y * n + x]! - z) / (r * c); if (b > hi) hi = b; } s += 1 / (1 + hi * hi); } p.open[q] = s / 12; }
}
/** Plants and snow by height, slope, wetness and the age of the ground. tree, snow: heights in m. */
export function clothe(p: Patch, o: { tree: number; snow: number; bare?: number; lush?: number; years?: number }): void {
  const n = p.n, c = p.size / n; each(p, (x, y, q) => { const i = q % n, j = (q / n) | 0; if (!i || !j || i === n - 1 || j === n - 1) return; const gx = (p.h[q + 1]! - p.h[q - 1]!) / (2 * c), gy = (p.h[q + n]! - p.h[q - n]!) / (2 * c), s = Math.hypot(gx, gy), z = p.h[q]!, v = fbm(x, y, 2, 900, 6, 0.6, c), age = p.age[q]!, soil = smooth(Math.log(30), Math.log(o.years ?? 1500), Math.log(1 + age));
    p.veg[q] = sat((o.lush ?? 1) * smooth(o.tree + 260, o.tree - 260, z + 260 * v + 400 * (s - 0.3)) * smooth(o.bare ?? 1.1, 0.55, s) * soil * (p.mat[q] === MAT.tuff ? 0.35 + 0.65 * smooth(0.5, 0.25, s) : 1));
    p.snow[q] = sat(smooth(o.snow - 200, o.snow + 260, z + 300 * v - 80 * gy / (0.3 + s) + 60 * (1 - p.open[q]!) * 6) * smooth(1.15, 0.7, s)); });
}
void mix;
