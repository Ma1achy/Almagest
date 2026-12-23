// Ground worn by water, solved once on a square map with the river law of planet-land and then read smoothly. The map folds back past its edge, so it never streaks.
import { Solver, regular } from '../planet-land/solve.ts'; import { at, past } from '../terrain/edge.ts'; import { smooth } from './lib.ts';
export interface Carved { n: number; size: number; x: number; y: number; h: Float32Array; a: Float32Array }
export interface Wear { n?: number; size: number; x?: number; y?: number; /** first ground and uplift, m */ h(x: number, y: number): number; U?(x: number, y: number): number; /** softness, may depend on the height */ K?: number; bed?(z: number): number; limit?: number; creep?: number; steps: number; dt: number; G?: number; sea?: number; seed?: number; /** which rim lets water out: all, or the side towards -y */ out?: 'all' | 'low' }
export function carve(w: Wear): Carved {
  const n = w.n ?? 384, N = n * n, c = w.size / n, x0 = (w.x ?? 0) - w.size / 2, y0 = (w.y ?? 0) - w.size / 2, f = () => new Float32Array(N), h = new Float64Array(N), U = f(), K = f().fill(w.K ?? 1), run = f().fill(c * c), kappa = f().fill(w.creep ?? 1500), limit = f().fill(w.limit ?? 0.8), fix = new Uint8Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, x = x0 + (i + 0.5) * c, y = y0 + (j + 0.5) * c; h[k] = w.h(x, y); U[k] = w.U?.(x, y) ?? 0; if (i === 0 || j === 0 || i === n - 1 || j === n - 1) fix[k] = w.out === 'low' && j > 0 ? 2 : 1; else if (w.sea !== undefined && h[k]! < w.sea) fix[k] = 1; }
  const S = new Solver(regular(n, n, (a, b) => c * Math.hypot(a, b)), { h, U, K, run, kappa, limit, fix, ...(w.bed ? { bed: (_: number, z: number) => w.bed!(z) } : {}) }, w.seed ?? 3, w.G ?? 0.3); S.roof = 1e9;
  for (let s = 0; s < w.steps; s++) { S.route(); S.gather(null, null); S.erode(w.dt, 0.6); } S.route(); S.gather(null, null); S.soften(2, 12);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (i < 2 || j < 2 || i > n - 3 || j > n - 3) h[j * n + i] = h[Math.min(n - 3, Math.max(2, j)) * n + Math.min(n - 3, Math.max(2, i))]!;   // the frame was held, not worn: it takes its neighbour's height
  const sh = (a: ArrayLike<number>, g = (v: number) => v) => { const o = new Float32Array(new SharedArrayBuffer(N * 4)); for (let i = 0; i < N; i++) o[i] = g(a[i]!); return o; }; return { n, size: w.size, x: w.x ?? 0, y: w.y ?? 0, h: sh(h), a: sh(S.A, v => Math.log10(v + 1)) };
}
export function readMap(M: Carved, x: number, y: number, A = M.h, seed = 1): number {
  past({ size: M.size, seed }, x - M.x + M.size / 2, y - M.y + M.size / 2); const n = M.n, c = M.size / n; let u = at.x / c - 0.5, v = at.y / c - 0.5; u = u < 1 ? 1 : u > n - 2.01 ? n - 2.01 : u; v = v < 1 ? 1 : v > n - 2.01 ? n - 2.01 : v; const i = (u + 0.5) | 0, j = (v + 0.5) | 0, a = u - i, b = v - j, o = j * n + i, wa = [0.5 * (0.5 - a) ** 2, 0.75 - a * a, 0.5 * (0.5 + a) ** 2], wb = [0.5 * (0.5 - b) ** 2, 0.75 - b * b, 0.5 * (0.5 + b) ** 2]; let s = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) s += wa[p + 1]! * wb[q + 1]! * A[o + q * n + p]!; return s;
}
void smooth;
