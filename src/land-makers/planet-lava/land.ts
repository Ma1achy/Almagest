// Lava land made by eruptions, one over another. Each flow passes on whatever it cannot hold (yield stress over slope, Hulme 1974),
// so margins are lobed, later flows go round earlier ones, and the busiest cells become the channel. Map scale, CPU, from a seed.
import { mix, rnd, sat, shared } from './fast.ts';

export interface Land { n: number; size: number; h: Float32Array; id: Float32Array; thick: Float32Array; s: Float32Array; dx: Float32Array; dy: Float32Array; flux: Float32Array }
export interface Eruption { x: number; y: number; volume: number; hold: number; id: number; line?: [number, number] }
/** base: starting ground. Coordinates run from -size/2 to size/2. */
export function newLand(n: number, size: number, base: (x: number, y: number) => number): Land {
  const L: Land = { n, size, h: shared(n * n), id: shared(n * n).fill(-1), thick: shared(n * n), s: shared(n * n), dx: shared(n * n), dy: shared(n * n), flux: shared(n * n) }, c = size / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) L.h[j * n + i] = base((i + 0.5) * c - size / 2, (j + 0.5) * c - size / 2); return L;
}
/** hold: thickness (m) kept on a slope of 0.05; it grows on flat ground. Volume in m3, fed in pulses. */
export function erupt(L: Land, e: Eruption, pulses = 60): number {
  const n = L.n, c = L.size / n, T = new Float32Array(n * n), S = new Float32Array(n * n).fill(1e9), Q = new Float32Array(n * n), DX = new Float32Array(n * n), DY = new Float32Array(n * n), qd = new Uint8Array(n * n), O = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1], D = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414], drop = new Float64Array(8); let work = 0;
  const src: number[] = []; const m = e.line ? Math.ceil(Math.hypot(...e.line) / c) + 1 : 1; for (let k = 0; k < m; k++) { const x = e.x + (e.line ? e.line[0] * k / m : 0), y = e.y + (e.line ? e.line[1] * k / m : 0); src.push(Math.floor((y + L.size / 2) / c) * n + Math.floor((x + L.size / 2) / c)); }
  let cur: number[] = [], nx: number[] = [];
  for (let p = 0; p < pulses; p++) {
    for (const q of src) { T[q]! += e.volume / (pulses * src.length * c * c); S[q] = 0; if (!qd[q]) { qd[q] = 1; cur.push(q); } }
    for (let it = 0; it < (p < pulses - 1 ? 60 : 500) && cur.length; it++) {
      nx = []; for (const q of cur) {
        qd[q] = 0; const i = q % n, j = (q / n) | 0; if (i < 2 || j < 2 || i > n - 3 || j > n - 3) { T[q] = 0; continue; }
        const a = L.h[q]! + T[q]!; let sum = 0, best = 0; for (let k = 0; k < 8; k++) { const r = q + O[k]!, d = (a - L.h[r]! - T[r]!) / D[k]!; drop[k] = d > 0 ? d * (0.45 + 1.1 * rnd(q, k, e.id * 31 + (p >> 2))) : 0; sum += drop[k]!; if (d > best) best = d; }
        const slope = best / c, keep = e.hold * (0.6 + 0.8 * rnd(q >> 2, j >> 2, e.id)) / (0.45 + slope / 0.09) * mix(1, 0.3, sat(Q[q]! / (22 * e.hold))), ex = T[q]! - keep; if (ex <= 0.03 * e.hold || sum <= 0) continue; work++;
        const give = Math.min(ex, best * 0.5); T[q]! -= give; Q[q]! += give; if (T[q]! > keep + 0.03 * e.hold && !qd[q]) { qd[q] = 1; nx.push(q); }
        for (let k = 0; k < 8; k++) if (drop[k]! > 0) { const r = q + O[k]!, f = give * drop[k]! / sum; T[r]! += f; const ns = S[q]! + D[k]! * c; if (ns < S[r]!) S[r] = ns; DX[q]! += f * [1, -1, 0, 0, 1, -1, 1, -1][k]!; DY[q]! += f * [0, 0, 1, -1, 1, 1, -1, -1][k]!; if (!qd[r]) { qd[r] = 1; nx.push(r); } }
      } cur = nx;
    }
  }
  for (let q = 0; q < n * n; q++) if (T[q]! > e.hold * 0.12) { L.h[q]! += T[q]!; L.id[q] = e.id; L.thick[q] = T[q]!; L.s[q] = S[q]!; const l = Math.hypot(DX[q]!, DY[q]!) || 1; L.dx[q] = DX[q]! / l; L.dy[q] = DY[q]! / l; L.flux[q] = Q[q]!; }
  return work;
}
/** Average neighbouring directions of the same flow so ropes and channels run smoothly. */
export function settle(L: Land, passes = 3): void {
  const n = L.n; for (let p = 0; p < passes; p++) for (const A of [L.dx, L.dy, L.flux, L.s, L.thick]) { const B = A.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const q = j * n + i, w = L.id[q]!; if (w < 0) continue; let s = B[q]! * 2, k = 2; for (const o of [1, -1, n, -n]) if (L.id[q + o] === w) { s += B[q + o]!; k++; } A[q] = s / k; } }
}
