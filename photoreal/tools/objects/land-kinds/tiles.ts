// Nested square tiles of ground round the viewer, each twice as wide as the last with the same number of cells.
// Pass A asks the land for its broad shape, pass C adds the material's own relief knowing slope and hollows from pass A, then each tile is met with the next, highest points are kept, and open sky is measured.
import { COST, mix, sat, smooth } from './lib.ts';
/** What a place knows about itself when it is asked for its material. */
export interface Site { x: number; y: number; z: number; /** broad slope, rise over run */ slope: number; gx: number; gy: number; /** length of the ground's normal, sqrt(1 + slope^2) */ k: number; fp: number; /** height of the very point being coloured, its broad ground, and the slope there with all relief */ at: number; z0: number; cut: number; /** on a solid (overhanging) body */ solid: boolean; /** upward part of the normal */ up: number;
  /** Hollowness at a scale of R metres: mean height of the ground R away less the height here, over R. + in hollows, - on crests. */ hollow(R: number): number; /** Steepest rise to ground R away: large under cliffs. */ rise(R: number): number }
export interface Out { h: number; r: number; g: number; b: number; /** roughness of the face, GGX alpha */ a: number; f0: number; /** 0 dry .. 1 under a film of water */ wet: number; /** how far light spreads inside before it leaves: snow, ice, salt */ soft: number }
export const tint = (S: Out, c: readonly number[], m = 1): void => { S.r = c[0]! * m; S.g = c[1]! * m; S.b = c[2]! * m; };
export const over = (S: Out, c: readonly number[], t: number, m = 1): void => { S.r = mix(S.r, c[0]! * m, t); S.g = mix(S.g, c[1]! * m, t); S.b = mix(S.b, c[2]! * m, t); };
/** Lay a thin coat of pigment. */
export const stain = (S: Out, k: readonly number[], t: number): void => { if (t <= 0) return; S.r *= Math.exp(-t * k[0]!); S.g *= Math.exp(-t * k[1]!); S.b *= Math.exp(-t * k[2]!); };
export interface Shape { /** how steep ground may be before the tile gives up holding its relief (length of the normal; default 5): beyond it the relief is drawn only by the walk along the ray, so a wall gets no streaks */ steep?: number; base(x: number, y: number, fp: number): number; matter(q: Site, s: Out): void }
export interface Tiles { n: number; K: number; c0: number; /** cell of each level, half its usable width, middle */ c: number[]; hw: number[]; cx: number[]; cy: number[]; B: Float32Array[]; H: Float32Array[]; V: Float32Array[]; M8: Float32Array[]; M64: Float32Array[]; /** height of standing water, where it is not all one level */ W?: Float32Array[] }
const f32 = (n: number) => new Float32Array(new SharedArrayBuffer(n * 4));
/** (ax, ay): the way the viewer looks; far tiles are pushed that way so that less is wasted behind. */
export function makeTiles(n: number, K: number, c0: number, x: number, y: number, ax: number, ay: number, back = 0.55, water = false): Tiles {
  const T: Tiles = { n, K, c0, c: Array.from({ length: K }, (_, k) => c0 * 2 ** k), hw: Array.from({ length: K }, (_, k) => (n / 2 - 3) * c0 * 2 ** k), cx: new Array<number>(K).fill(0), cy: new Array<number>(K).fill(0), B: [], H: [], V: [], M8: [], M64: [], ...(water ? { W: [] } : {}) };
  for (let k = 0; k < K; k++) { const c = c0 * 2 ** k, s = c * n / 2 * back; T.cx[k] = Math.round((x + ax * s) / (64 * c)) * 64 * c; T.cy[k] = Math.round((y + ay * s) / (64 * c)) * 64 * c; T.B.push(f32(n * n)); T.H.push(f32(n * n)); T.V.push(f32(n * n / 4)); T.M8.push(f32(n * n / 64)); T.M64.push(f32(n * n / 4096)); T.W?.push(f32(n * n)); } return T;
}
/** Finest tile that holds the place, or K. */
export function levelOf(T: Tiles, x: number, y: number, k = 0): number { const { hw, cx, cy, K } = T; for (; k < K; k++) { const s = hw[k]!, u = x - cx[k]!, v = y - cy[k]!; if (u < s && u > -s && v < s && v > -s) return k; } return k; }
export function read(T: Tiles, A: Float32Array[], k: number, x: number, y: number): number {
  COST.read++; const n = T.n, c = T.c[k]!; let u = (x - T.cx[k]!) / c + n / 2, v = (y - T.cy[k]!) / c + n / 2; u = u < 0 ? 0 : u > n - 1.001 ? n - 1.001 : u; v = v < 0 ? 0 : v > n - 1.001 ? n - 1.001 : v; const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i, G = A[k]!; const p = G[o]! + (G[o + 1]! - G[o]!) * a, q = G[o + n]! + (G[o + n + 1]! - G[o + n]!) * a; return p + (q - p) * b;
}
/** Smooth (quadratic) read with slope. */
export const QR = { h: 0, x: 0, y: 0 };
export function readQ(T: Tiles, A: Float32Array[], k: number, x: number, y: number): void {
  COST.read++; const n = T.n, c = T.c[k]!; let u = (x - T.cx[k]!) / c + n / 2, v = (y - T.cy[k]!) / c + n / 2; u = u < 1 ? 1 : u > n - 2.001 ? n - 2.001 : u; v = v < 1 ? 1 : v > n - 2.001 ? n - 2.001 : v; const i = (u + 0.5) | 0, j = (v + 0.5) | 0, a = u - i, b = v - j, G = A[k]!;
  const a0 = 0.5 * (0.5 - a) ** 2, a1 = 0.75 - a * a, a2 = 0.5 * (0.5 + a) ** 2, b0 = 0.5 * (0.5 - b) ** 2, b1 = 0.75 - b * b, b2 = 0.5 * (0.5 + b) ** 2, d0 = a - 0.5, d1 = -2 * a, d2 = a + 0.5, e0 = b - 0.5, e1 = -2 * b, e2 = b + 0.5; let o = (j - 1) * n + i - 1; const p0 = G[o]!, p1 = G[o + 1]!, p2 = G[o + 2]!; o += n; const q0 = G[o]!, q1 = G[o + 1]!, q2 = G[o + 2]!; o += n; const r0 = G[o]!, r1 = G[o + 1]!, r2 = G[o + 2]!;
  const P = a0 * p0 + a1 * p1 + a2 * p2, Q = a0 * q0 + a1 * q1 + a2 * q2, R = a0 * r0 + a1 * r1 + a2 * r2; QR.h = b0 * P + b1 * Q + b2 * R; QR.y = (e0 * P + e1 * Q + e2 * R) / c; QR.x = (b0 * (d0 * p0 + d1 * p1 + d2 * p2) + b1 * (d0 * q0 + d1 * q1 + d2 * q2) + b2 * (d0 * r0 + d1 * r1 + d2 * r2)) / c;
}
/** Broad ground at a scale: the coarsest tile that still has two cells in R. */
export function baseAt(T: Tiles, x: number, y: number, R: number): number { const k = Math.min(T.K - 1, levelOf(T, x, y, Math.min(T.K - 1, Math.max(0, Math.floor(Math.log2(R / T.c0)) - 1)))); return read(T, T.B, k, x, y); }
export class Place implements Site {
  x = 0; y = 0; z = 0; slope = 0; gx = 0; gy = 0; k = 1; fp = 1; at = 0; z0 = 0; cut = 0; solid = false; up = 1; T: Tiles; private x0 = 0; private y0 = 0; private hs = new Map<number, number>(); private rs = new Map<number, number>();
  constructor(T: Tiles) { this.T = T; }
  /** Take the place's broad facts from the tiles. Small moves for a slope or a ray's step may keep them. */
  set(x: number, y: number, fp: number, l = levelOf(this.T, x, y)): void { const T = this.T; l = Math.min(l, T.K - 1); readQ(T, T.B, l, x, y); this.x = this.x0 = x; this.y = this.y0 = y; this.z = this.at = this.z0 = QR.h; this.cut = 0; this.gx = QR.x; this.gy = QR.y; this.slope = Math.hypot(QR.x, QR.y); this.k = Math.sqrt(1 + this.slope ** 2); this.up = 1 / this.k; this.fp = fp; this.solid = false; this.hs.clear(); this.rs.clear(); }
  hollow(R: number): number { let v = this.hs.get(R); if (v === undefined) { const T = this.T, x = this.x0, y = this.y0, d = 0.7 * R; v = ((baseAt(T, x + R, y, R) + baseAt(T, x - R, y, R) + baseAt(T, x, y + R, R) + baseAt(T, x, y - R, R) + baseAt(T, x + d, y + d, R) + baseAt(T, x - d, y + d, R) + baseAt(T, x + d, y - d, R) + baseAt(T, x - d, y - d, R)) / 8 - baseAt(T, x, y, R)) / R; this.hs.set(R, v); } return v; }
  rise(R: number): number { let v = this.rs.get(R); if (v === undefined) { const T = this.T, x = this.x0, y = this.y0, z = baseAt(T, x, y, R); v = 0; for (let i = 0; i < 8; i++) { const a = i * 0.7854; v = Math.max(v, (baseAt(T, x + R * Math.cos(a), y + R * Math.sin(a), R) - z) / R); } this.rs.set(R, v); } return v; }
}
export const blank = (): Out => ({ h: 0, r: 0.2, g: 0.2, b: 0.2, a: 1, f0: 0.04, wet: 0, soft: 0 });
export interface Job { T: Tiles; L: Shape; /** eye on the plan, look, half the width of what must be fine */ x: number; y: number; ax: number; ay: number; cone: number; ctr: Int32Array; workers: number; tall: number; /** nearest ground in sight, m */ near?: number; level?(x: number, y: number): number }
const STRIP = 32;
/** Shared run of all passes: every worker calls this. Work is taken strip by strip; a barrier stands between passes. */
export function bake(J: Job): number[] {
  const { T, L, ctr } = J, n = T.n, K = T.K, S = blank(), Q = new Place(T), times: number[] = []; let bar = 0, t0 = performance.now();
  const pass = (count: number, f: (i: number) => void) => { const p = 2 + bar; for (let i; (i = Atomics.add(ctr, p, 1)) < count;) f(i); bar++; if (Atomics.add(ctr, 0, 1) === J.workers * bar - 1) { Atomics.store(ctr, 1, bar); Atomics.notify(ctr, 1); } else for (let c; (c = Atomics.load(ctr, 1)) < bar;) Atomics.wait(ctr, 1, c, 1000); const t = performance.now(); times.push(t - t0); t0 = t; };
  const strips = n / STRIP;
  pass(K * strips, w => { const k = (w / strips) | 0, c = T.c[k]!, B = T.B[k]!, x0 = T.cx[k]! - n / 2 * c, y0 = T.cy[k]! - n / 2 * c; for (let j = (w % strips) * STRIP, e = j + STRIP; j < e; j++) for (let i = 0; i < n; i++) B[j * n + i] = L.base(x0 + i * c, y0 + j * c, c); if (T.W && J.level) for (let j = (w % strips) * STRIP, e = j + STRIP; j < e; j++) for (let i = 0; i < n; i++) T.W[k]![j * n + i] = J.level(x0 + i * c, y0 + j * c); });
  pass(K * strips, w => { const k = (w / strips) | 0, c = T.c[k]!, B = T.B[k]!, H = T.H[k]!, x0 = T.cx[k]! - n / 2 * c, y0 = T.cy[k]! - n / 2 * c, near = 40 * c + 60 * T.c0; for (let j = (w % strips) * STRIP, e = j + STRIP; j < e; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, x = x0 + i * c, y = y0 + j * c, dx = x - J.x, dy = y - J.y, al = dx * J.ax + dy * J.ay; H[o] = B[o]!; if (k && i > n * 0.3 && i < n * 0.68 && j > n * 0.3 && j < n * 0.68 && levelOf(T, x, y, k - 1) < k) { if ((i | j) & 1) { H[o] = H[(j - (j & 1)) * n + i - (i & 1)]!; if (H[o] === 0) H[o] = B[o]!; continue; } }
    else if (al + near < 0 || dx * dx + dy * dy < (0.6 * (J.near ?? 0) - 8 * c) ** 2 * (0.6 * (J.near ?? 0) > 8 * c ? 1 : 0) || Math.abs(dy * J.ax - dx * J.ay) > J.cone * (al + near) + near) continue; Q.set(x, y, c, k); Q.fp = c * Math.min(Q.k, 4); S.h = 0; COST.matter++; L.matter(Q, S); H[o] = B[o]! + S.h * Math.min(Q.k, 1.8) / (1 + (Q.k / (L.steep ?? 5)) ** 2); } });
  // edges, coarse to fine: the outer tenth of a tile goes over into the next tile's ground
  for (let k = K - 2; k >= 0; k--) pass(strips, w => { const c = T.c[k]!, H = T.H[k]!, x0 = T.cx[k]! - n / 2 * c, y0 = T.cy[k]! - n / 2 * c; for (let j = w * STRIP, e = j + STRIP; j < e; j++) for (let i = 0; i < n; i++) { const m = Math.min(i, j, n - 1 - i, n - 1 - j) / n; if (m < 0.06) H[j * n + i] = mix(read(T, T.H, k + 1, x0 + i * c, y0 + j * c), H[j * n + i]!, smooth(0.004, 0.06, m)); } });
  pass(K * strips, w => { const k = (w / strips) | 0, H = T.H[k]!, M = T.M8[k]!, w8 = T.W?.[k], m = n / 8, a = (w % strips) * STRIP / 8; for (let q = a; q < a + STRIP / 8; q++) for (let p = 0; p < m; p++) { let v = -1e9; for (let j = Math.max(0, q * 8 - 1); j <= Math.min(n - 1, q * 8 + 9); j++) for (let i = Math.max(0, p * 8 - 1); i <= Math.min(n - 1, p * 8 + 9); i++) { const h = H[j * n + i]!; if (h > v) v = h; if (w8 && w8[j * n + i]! > v) v = w8[j * n + i]!; } M[q * m + p] = v; } });
  pass(K, k => { const M = T.M8[k]!, U = T.M64[k]!, m = n / 8, u = n / 64; U.fill(-1e9); for (let q = 0; q < m; q++) for (let p = 0; p < m; p++) { const o = (q >> 3) * u + (p >> 3); if (M[q * m + p]! > U[o]!) U[o] = M[q * m + p]!; } });
  // open sky over each second cell: highest ground along eight ways, near and far
  const m = n / 2, half = STRIP / 2, CA = Array.from({ length: 32 }, (_, i) => Math.cos(i * 0.19634954)), SA = Array.from({ length: 32 }, (_, i) => Math.sin(i * 0.19634954)), LV = Array.from({ length: 9 }, (_, q) => Math.max(0, Math.floor(Math.log2(1.5 * 2.1 ** q)) - 2));
  pass(K * strips, w => { const k = (w / strips) | 0, c = T.c[k]!, H = T.H[k]!, V = T.V[k]!, x0 = T.cx[k]! - n / 2 * c, y0 = T.cy[k]! - n / 2 * c; for (let j = (w % strips) * half, e = j + half; j < e; j++) for (let i = 0; i < m; i++) {
    const x = x0 + 2 * i * c, y = y0 + 2 * j * c, dx = x - J.x, dy = y - J.y, al = dx * J.ax + dy * J.ay; if (al + 40 * c < 0 || Math.abs(dy * J.ax - dx * J.ay) > J.cone * (al + 40 * c) + 40 * c) { V[j * m + i] = 1; continue; } const h = H[2 * j * n + 2 * i]!; let s = 0;
    for (let a = 0; a < 8; a++) { const an = a * 4 + ((i * 7 + j * 3) & 3), ca = CA[an]!, sa = SA[an]!; let t = 0, r = 1.5 * c, l = k; for (let q = 0; q < 9; q++, r *= 2.1) { const X = x + ca * r, Y = y + sa * r; l = levelOf(T, X, Y, k + LV[q]!); if (l >= K) break; const v = (read(T, T.H, l, X, Y) - h) / r; if (v > t) t = v; } s += 1 / (1 + t * t); } V[j * m + i] = s / 8; } });
  return times;
}
export function openAt(T: Tiles, k: number, x: number, y: number): number { const n = T.n / 2, c = 2 * T.c[k]!; let u = (x - T.cx[k]!) / c + n / 2, v = (y - T.cy[k]!) / c + n / 2; u = u < 0 ? 0 : u > n - 1.001 ? n - 1.001 : u; v = v < 0 ? 0 : v > n - 1.001 ? n - 1.001 : v; const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i, G = T.V[k]!; return sat((G[o]! * (1 - a) + G[o + 1]! * a) * (1 - b) + (G[o + n]! * (1 - a) + G[o + n + 1]! * a) * b); }
