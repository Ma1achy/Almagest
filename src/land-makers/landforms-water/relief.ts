// Mountains and valleys around a landform: planet-land's river and hillslope solver on a region, coarse to fine.
import { Solver, regular, type Fields } from '../planet-land/solve.ts';
import { type Region, n2 } from './region.ts';

/** Bicubic doubling. */
export function double(a: Float64Array | Float32Array, n: number): Float64Array<ArrayBuffer> {
  const m = 2 * n, o = new Float64Array(m * m), t = new Float64Array(m * n), at = (i: number) => i < 0 ? 0 : i >= n ? n - 1 : i, w = [-0.0703125, 0.8671875, 0.2265625, -0.0234375];
  for (let y = 0; y < n; y++) for (let x = 0; x < m; x++) { const i = (x - 1) >> 1, odd = x & 1; let s = 0; for (let k = 0; k < 4; k++) s += a[y * n + at(i - 1 + k)]! * w[odd ? k : 3 - k]!; t[y * m + x] = s; }
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = (y - 1) >> 1, odd = y & 1; let s = 0; for (let k = 0; k < 4; k++) s += t[at(i - 1 + k) * m + x]! * w[odd ? k : 3 - k]!; o[y * m + x] = s; }
  return o;
}
export interface ReliefIn {
  uplift: (x: number, y: number) => number;                 // channel steepness, about 20 (hills) to 250 (high mountains)
  soft?: (x: number, y: number) => number;                  // softness of rock, 1 ordinary
  bed?: (i: number, h: number, x: number, y: number) => number;
  steepness?: (h: number, x: number, y: number) => number;  // slope that holds, by the bed met there
  fix?: (x: number, y: number, dx: number) => number | null;            // held height (sea, plain, trunk river) or null
  limit?: number; creep?: number; steps?: number[]; coarse?: number; start?: (x: number, y: number) => number; dt?: number; run?: number; silt?: number;
}
/** Fills r.rock and r.A. steps: rounds at each grid, coarsest first. */
export function relief(r: Region, q: ReliefIn): void {
  const steps = q.steps ?? [120, 50, 24, 10], lev = steps.length; let n = r.n >> (lev - 1), h: Float64Array | null = null;
  for (let l = 0; l < lev; l++, n *= 2) {
    const dx = r.dx * r.n / n, N = n * n, net = regular(n, n, (i, j) => Math.hypot(i, j) * dx), f: Fields = { h: h ? double(h, n >> 1) : new Float64Array(N), U: new Float32Array(N), K: new Float32Array(N), run: new Float32Array(N).fill(dx * dx * (q.run ?? 1)), kappa: q.creep ? new Float32Array(N).fill(q.creep) : null, limit: new Float32Array(N).fill(q.limit ?? 0.75), fix: new Uint8Array(N) };
    if (q.bed) { const b = q.bed; f.bed = (i, z) => b(i, z, (i % n + 0.5) * dx, ((i / n | 0) + 0.5) * dx); }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, X = (x + 0.5) * dx, Y = (y + 0.5) * dx, e = x === 0 || y === 0 || x === n - 1 || y === n - 1, v = q.fix?.(X, Y, dx) ?? null; f.U[i] = q.uplift(X, Y); f.K[i] = q.soft?.(X, Y) ?? 1; if (!h) f.h[i] = (q.start?.(X, Y) ?? 0) + 4 * n2(X / dx / 3, Y / dx / 3, r.seed) + 4; if (v !== null) { f.fix[i] = 1; f.h[i] = v; } else if (e && !q.fix) { f.fix[i] = 1; f.h[i] = q.start?.(X, Y) ?? 0; } else if (e) f.fix[i] = 0; }
    if (q.fix) for (let x = 0; x < n; x++) for (const i of [x, (n - 1) * n + x, x * n, x * n + n - 1]) if (!f.fix[i]) { f.fix[i] = 2; }
    const s = new Solver(net, f, r.seed | 1, 0.4); for (let k = 0; k < steps[l]!; k++) { if (q.fix) for (let x = 1; x < n - 1; x++) { f.h[x] = f.h[x + n]! + 2; f.h[(n - 1) * n + x] = f.h[(n - 2) * n + x]! + 2; f.h[x * n] = f.h[x * n + 1]! + 2; f.h[x * n + n - 1] = f.h[x * n + n - 2]! + 2; } if (q.steepness) for (let i = 0; i < N; i++) f.limit[i] = q.steepness(f.h[i]!, 0, 0); s.route(); s.gather(null, null); s.erode(q.dt ?? 1.5, q.silt ?? 0.5); if (f.kappa) s.creep((q.dt ?? 1) * 0.5); }
    if (l === lev - 1) { s.route(); s.gather(null, null); s.soften(2, 12); for (let i = 0; i < N; i++) { r.rock[i] = f.h[i]!; r.A[i] = s.A[i]!; } } h = f.h;
  }
}
