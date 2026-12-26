// Ground march, lava as area lights, gas volume lit by lava, sun and sky. One march, one camera; metres, z up; light in linear BT.2020 cd/m2.
import { bil, mix, quad, rnd, sat, shared, smooth } from './fast.ts';

// ---- terrain: nested height grids, finest first, with block maxima to skip empty air
export interface Grid { n: number; size: number; cx: number; cy: number; h: Float32Array; max: Float32Array; b: number; /** Edge share over which the next grid takes over. */ blend?: number }
export const BLOCK = 16;
export function grid(n: number, size: number, h: Float32Array, cx = 0, cy = 0): Grid { return { n, size, cx, cy, h, max: shared(Math.ceil(n / BLOCK) ** 2), b: Math.ceil(n / BLOCK) }; }
export function blockMax(g: Grid): Grid { const { n, b } = g; g.max.fill(-1e9); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = g.h[j * n + i]!, q0 = Math.max(0, ((i - 2) / BLOCK) | 0), q1 = Math.min(b - 1, ((i + 2) / BLOCK) | 0), r0 = Math.max(0, ((j - 2) / BLOCK) | 0), r1 = Math.min(b - 1, ((j + 2) / BLOCK) | 0); for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) if (v > g.max[r * b + q]!) g.max[r * b + q] = v; } return g; }
export function ground(gs: Grid[], x: number, y: number): number {
  let H = 0, w = 1; for (let k = 0; k < gs.length; k++) { const g = gs[k]!, c = g.size / g.n, u = (x - g.cx + g.size / 2) / c - 0.5, v = (y - g.cy + g.size / 2) / c - 0.5, last = k === gs.length - 1, e = Math.min(u, v, g.n - 1 - u, g.n - 1 - v) / (g.n * (g.blend ?? 0.06)); if (e <= 0 && !last) continue; const h = quad(g.h, g.n, g.n, u, v), a = last ? 1 : e > 1 ? 1 : e * e * (3 - 2 * e); H += w * a * h; w *= 1 - a; if (w <= 0) break; } return H;
}

// ---- lights: patches of melt. 10 numbers each: place, normal (0 = shines all ways), radiance x area in three bands, area
export type Lights = Float32Array; export const LN = 10;

// ---- gas and ash in a box
export interface Vol { x0: number; y0: number; z0: number; dx: number; dz: number; nx: number; ny: number; nz: number; rho: Float32Array; lit: Float32Array; ls: number; alb: number[]; sunG: number; sun: number[]; sunDir: number[]; amb: number[]; detail?: number; dl?: number; time?: number }
export function volume(x0: number, y0: number, z0: number, sx: number, sy: number, sz: number, dx: number, ls: number, o: Partial<Vol> = {}): Vol {
  const nx = Math.ceil(sx / dx), ny = Math.ceil(sy / dx), nz = Math.ceil(sz / dx), lx = Math.ceil(nx / ls) + 1, ly = Math.ceil(ny / ls) + 1, lz = Math.ceil(nz / ls) + 1;
  return { x0, y0, z0, dx, dz: dx, nx, ny, nz, rho: shared(nx * ny * nz), lit: shared(lx * ly * lz * 5), ls, alb: [1, 1, 1], sunG: 0.5, sun: [0, 0, 0], sunDir: [0, 0, 1], amb: [0, 0, 0], ...o };
}
export function rhoAt(v: Vol, x: number, y: number, z: number): number {
  const a = (x - v.x0) / v.dx - 0.5, b = (y - v.y0) / v.dx - 0.5, c = (z - v.z0) / v.dz - 0.5; if (a < 0 || b < 0 || c < 0 || a >= v.nx - 1 || b >= v.ny - 1 || c >= v.nz - 1) return 0;
  const i = a | 0, j = b | 0, k = c | 0, f = a - i, g = b - j, h = c - k, n = v.nx, m = n * v.ny, o = k * m + j * n + i, R = v.rho;
  const p = (R[o]! * (1 - f) + R[o + 1]! * f) * (1 - g) + (R[o + n]! * (1 - f) + R[o + n + 1]! * f) * g, q = (R[o + m]! * (1 - f) + R[o + m + 1]! * f) * (1 - g) + (R[o + m + n]! * (1 - f) + R[o + m + n + 1]! * f) * g; return p + (q - p) * h;
}
const lit5 = new Float64Array(5);
function litAt(v: Vol, x: number, y: number, z: number): void {
  const s = v.dx * v.ls, lx = Math.ceil(v.nx / v.ls) + 1, ly = Math.ceil(v.ny / v.ls) + 1, lz = Math.ceil(v.nz / v.ls) + 1; let a = (x - v.x0) / s, b = (y - v.y0) / s, c = (z - v.z0) / s;
  a = Math.min(Math.max(a, 0), lx - 1.001); b = Math.min(Math.max(b, 0), ly - 1.001); c = Math.min(Math.max(c, 0), lz - 1.001); const i = a | 0, j = b | 0, k = c | 0, f = a - i, g = b - j, h = c - k; lit5.fill(0);
  for (let e = 0; e < 8; e++) { const w = (e & 1 ? f : 1 - f) * (e & 2 ? g : 1 - g) * (e & 4 ? h : 1 - h); if (w === 0) continue; const o = (((k + (e >> 2)) * ly + j + ((e >> 1) & 1)) * lx + i + (e & 1)) * 5; for (let q = 0; q < 5; q++) lit5[q]! += w * v.lit[o + q]!; }
}
/** Optical depth along a segment through the box. */
export function depth(v: Vol, x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, steps: number): number { let s = 0; const d = len / steps; for (let i = 0; i < steps; i++) { const t = (i + 0.5) * d; s += rhoAt(v, x + dx * t, y + dy * t, z + dz * t); } return s * d; }
/** Fraction that still arrives, with a crude allowance for light scattered on the way (OURS): the plain law, or a weaker beam spreading four times further. */
const through = (tau: number) => Math.max(Math.exp(-tau), 0.6 * Math.exp(-0.25 * tau));
/** Light grid, one slab: lava light (3 bands), sun, open sky. */
export function lightSlab(a: { v: Vol; L: Lights; gs?: Grid[] }, k0: number, k1: number): void {
  const { v, L } = a, s = v.dx * v.ls, lx = Math.ceil(v.nx / v.ls) + 1, ly = Math.ceil(v.ny / v.ls) + 1, m = L.length / LN, big = v.dx * Math.max(v.nx, v.ny, v.nz), sunny = v.sun[1]! > 0;
  for (let k = k0; k < k1; k++) for (let j = 0; j < ly; j++) for (let i = 0; i < lx; i++) {
    const x = v.x0 + i * s, y = v.y0 + j * s, z = v.z0 + k * s, o = ((k * ly + j) * lx + i) * 5; let r = 0, g = 0, b = 0;
    for (let q = 0; q < m; q++) { const e = q * LN, dx = L[e]! - x, dy = L[e + 1]! - y, dz = L[e + 2]! - z, d2 = dx * dx + dy * dy + dz * dz + L[e + 9]! * 0.3 + 1e-3, d = Math.sqrt(d2), nn = L[e + 3]! * L[e + 3]! + L[e + 4]! * L[e + 4]! + L[e + 5]! * L[e + 5]!, c = nn > 0 ? -(L[e + 3]! * dx + L[e + 4]! * dy + L[e + 5]! * dz) / d : 0.25; if (c <= 0) continue; const w = c / d2 * through(depth(v, x, y, z, dx / d, dy / d, dz / d, d, 7)) / (4 * Math.PI); r += w * L[e + 6]!; g += w * L[e + 7]!; b += w * L[e + 8]!; }
    v.lit[o] = r; v.lit[o + 1] = g; v.lit[o + 2] = b; let S = 0; if (sunny) { S = through(depth(v, x, y, z, v.sunDir[0]!, v.sunDir[1]!, v.sunDir[2]!, big, 40)); if (a.gs && S > 0.01 && blocked(a.gs, x, y, z, v.sunDir[0]!, v.sunDir[1]!, v.sunDir[2]!, big)) S = 0; } v.lit[o + 3] = S;
    let A = 0; for (let q = 0; q < 6; q++) { const u = q * 1.0472, c = q ? 0.45 : 1, h = Math.sqrt(1 - c * c); A += through(depth(v, x, y, z, h * Math.cos(u), h * Math.sin(u), c, big * 0.6, 10)) / 6; } v.lit[o + 4] = A;
  }
}
export const slabs = (v: Vol) => Math.ceil(v.nz / v.ls) + 1;

/** Is a ray stopped by the ground? Coarse grids only. */
export function blocked(gs: Grid[], x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number): boolean {
  const c0 = gs[0]!.size / gs[0]!.n; let t = c0 * 1.2; for (let i = 0; i < 70 && t < len; i++) { const d = z + dz * t - ground(gs, x + dx * t, y + dy * t); if (d < -0.02 * c0) return true; if (dz > 0 && z + dz * t > TOP) return false; t += Math.max(c0 * 0.8, d * 0.6, t * 0.02); } return false;
}
let TOP = 1e9; export const setTop = (z: number) => { TOP = z; };

// ---- the view
export interface Hit { x: number; y: number; z: number; t: number; fp: number; nx: number; ny: number; nz: number; dx: number; dy: number; dz: number; r: number }
export interface View {
  W: number; H: number; eye: number[]; f: number[]; r: number[]; u: number[]; tan: number; gs: Grid[]; add: number; far: number; planetR: number;
  /** Height with fine detail for a footprint, m. */ height: (x: number, y: number, fp: number) => number;
  /** Optional cheap upper bound of `height`, to step over open ground without reading its detail. */ cap?: (x: number, y: number, fp: number) => number;
  /** Clearance in space, where walls are solid (terrain/face.ts); else z less height. */ gap?: (x: number, y: number, z: number, fp: number) => number;
  /** Outgoing light at a hit. */ shade: (h: Hit, out: Float32Array) => void;
  sky: (d: number[], out: Float32Array) => void; vols: Vol[]; haze?: { beta: number[]; H: number }; volStep?: number;
}
export interface Frame { W: number; H: number; rgb: Float32Array; t: Float32Array; knots: Float32Array; kd: number }
export const KN = 8;
export function frame(W: number, H: number, kd = 1000): Frame { return { W, H, rgb: shared(W * H * 3), t: shared(W * H), knots: shared((W >> 2) * (H >> 2) * KN), kd }; }
export function look(eye: number[], at: number[], fov: number, up = [0, 0, 1]): Pick<View, 'eye' | 'f' | 'r' | 'u' | 'tan'> {
  const f = nrm([at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!]), r = nrm(crs(f, up)), u = crs(r, f); return { eye, f, r, u, tan: Math.tan(fov * Math.PI / 360) };
}
export const crs = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const nrm = (a: number[]) => { const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; };
const hg = (g: number, c: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * c) ** 1.5);
export const COST = { rays: 0, steps: 0, vol: 0 };

/** Distance to the ground, or 1e9. */
export function march(v: View, o: number[], dx: number, dy: number, dz: number, px: number): number {
  const gs = v.gs, inv = 1 / (2 * v.planetR); let t = 0.05, tp = 0;
  for (let i = 0; i < 700; i++) {
    COST.steps++; const x = o[0]! + dx * t, y = o[1]! + dy * t, z = o[2]! + dz * t + t * t * inv; let g = gs[0]!, k = 0;
    for (; k < gs.length; k++) { g = gs[k]!; if (Math.abs(x - g.cx) < g.size / 2 && Math.abs(y - g.cy) < g.size / 2) break; } if (k === gs.length) return 1e9;
    const c = g.size / g.n * BLOCK, u = (x - g.cx + g.size / 2) / c, w = (y - g.cy + g.size / 2) / c, bi = Math.min(g.b - 1, u | 0), bj = Math.min(g.b - 1, w | 0), M = g.max[bj * g.b + bi]! + v.add, a = z - M;
    if (a > 0) { const ex = dx > 1e-9 ? (bi + 1 - u) * c / dx : dx < -1e-9 ? (bi - u) * c / dx : 1e9, ey = dy > 1e-9 ? (bj + 1 - w) * c / dy : dy < -1e-9 ? (bj - w) * c / dy : 1e9, ez = dz < -1e-9 ? a / -dz : 1e9; tp = t; t += Math.min(ex, ey, ez) + c * 0.002 + t * 1e-6; if (t > v.far) return 1e9; continue; }
    const fp = px * t; if (v.cap) { const a = z - v.cap(x, y, fp); if (a > 0.5 + 0.02 * t * px * 100) { tp = t; t += a * 0.6; if (t > v.far) return 1e9; continue; } }
    const d = v.gap ? v.gap(x, y, z, fp) : z - v.height(x, y, fp);
    if (d < 0) { let lo = tp, hi = t; for (let q = 0; q < 9; q++) { const m = (lo + hi) / 2, X = o[0]! + dx * m, Y = o[1]! + dy * m, Z = o[2]! + dz * m + m * m * inv; if ((v.gap ? v.gap(X, Y, Z, fp) : Z - v.height(X, Y, fp)) < 0) hi = m; else lo = m; } return hi; }
    tp = t; t += Math.max(d * 0.42, fp * 0.7, 0.004); if (t > v.far) return 1e9;
  } return t;
}
/** Rows j0..j1 of a frame. Module `make` functions build the View once per worker. */
export function rows(v: View, F: Frame, j0: number, j1: number, seed = 1): void {
  const px = 2 * v.tan / F.H, col = new Float32Array(3), bg = new Float32Array(3), h: Hit = { x: 0, y: 0, z: 0, t: 0, fp: 0, nx: 0, ny: 0, nz: 1, dx: 0, dy: 0, dz: 0, r: 0 }, d = [0, 0, 0], W4 = F.W >> 2, H4 = F.H >> 2;
  for (let j = j0; j < j1; j++) for (let i = 0; i < F.W; i++) {
    COST.rays++; const a = (i + rnd(i, j, seed) - F.W / 2) * px, b = (F.H / 2 - j - rnd(i, j, seed + 7)) * px; let X = v.f[0]! + v.r[0]! * a + v.u[0]! * b, Y = v.f[1]! + v.r[1]! * a + v.u[1]! * b, Z = v.f[2]! + v.r[2]! * a + v.u[2]! * b; const l = 1 / Math.hypot(X, Y, Z); X *= l; Y *= l; Z *= l;
    const t = march(v, v.eye, X, Y, Z, px * l), q = j * F.W + i; F.t[q] = t; col.fill(0); d[0] = X; d[1] = Y; d[2] = Z;
    if (t < 1e8) {
      h.t = t; h.x = v.eye[0]! + X * t; h.y = v.eye[1]! + Y * t; h.fp = px * l * t; h.z = v.gap ? v.eye[2]! + Z * t + t * t / (2 * v.planetR) : v.height(h.x, h.y, h.fp); const e = Math.max(h.fp * 0.6, 0.002), gx = (v.height(h.x + e, h.y, h.fp) - v.height(h.x - e, h.y, h.fp)) / (2 * e), gy = (v.height(h.x, h.y + e, h.fp) - v.height(h.x, h.y - e, h.fp)) / (2 * e), n = 1 / Math.sqrt(1 + gx * gx + gy * gy);
      h.nx = -gx * n; h.ny = -gy * n; h.nz = n; h.dx = X; h.dy = Y; h.dz = Z; h.r = rnd(i, j, seed + 3); v.shade(h, col);
      if (v.haze) { d[2] = Math.max(0.015, Z); const s = Math.hypot(d[0]!, d[1]!, d[2]!); d[0]! /= s; d[1]! /= s; d[2]! /= s; bg.fill(0); v.sky(d, bg); d[2] = Z; const Hh = v.haze.H, zz = Z * t / Hh, path = t * Math.exp(-Math.max(0, v.eye[2]!) / Hh) * (Math.abs(zz) > 1e-4 ? (1 - Math.exp(-zz)) / zz : 1); for (let c = 0; c < 3; c++) { const T = Math.exp(-v.haze.beta[c]! * path); col[c] = col[c]! * T + bg[c]! * (1 - T); } }
    } else v.sky(d, col);
    // gas in front, nearest box last so the blend order holds for separate boxes
    const kn = !(i & 3) && !(j & 3) && (i >> 2) < W4 && (j >> 2) < H4 ? ((j >> 2) * W4 + (i >> 2)) * KN : -1; if (kn >= 0) for (let k = 0; k < KN; k++) F.knots[kn + k] = 1;
    for (const V of v.vols) {
      const inv = 1 / (2 * v.planetR), sag = Math.min(V.nz * V.dz * 4, (Math.hypot(V.x0 + V.nx * V.dx / 2 - v.eye[0]!, V.y0 + V.ny * V.dx / 2 - v.eye[1]!) + 0.71 * Math.max(V.nx, V.ny) * V.dx) ** 2 * inv);      // the box bends with the globe, like the ground
      let t0 = 0, t1 = t; for (const [p, w, lo, hi] of [[v.eye[0]!, X, V.x0, V.x0 + V.nx * V.dx], [v.eye[1]!, Y, V.y0, V.y0 + V.ny * V.dx], [v.eye[2]!, Z, V.z0 - sag, V.z0 + V.nz * V.dz]] as [number, number, number, number][]) { const A = (lo - p) / (w || 1e-12), B = (hi - p) / (w || 1e-12); t0 = Math.max(t0, Math.min(A, B)); t1 = Math.min(t1, Math.max(A, B)); } if (t1 <= t0) continue;
      const n = Math.min(260, Math.max(4, Math.ceil((t1 - t0) / (V.dx * (v.volStep ?? 1)))), 260), dt = (t1 - t0) / n, ph = V.sun[1]! > 0 ? 0.75 * hg(V.sunG, X * V.sunDir[0]! + Y * V.sunDir[1]! + Z * V.sunDir[2]!) + 0.25 * hg(-0.1, 0) : 0, jit = rnd(i, j, seed + 5); let T = 1, r = 0, g = 0, bb = 0, kd = 0;
      for (let s = 0; s < n; s++) {
        const tt = t0 + (s + jit) * dt, x = v.eye[0]! + X * tt, y = v.eye[1]! + Y * tt, z = v.eye[2]! + Z * tt + tt * tt * inv; let R = rhoAt(V, x, y, z); COST.vol++; if (kn >= 0) while (kd < KN && F.kd * (kd + 1) / KN <= tt) F.knots[kn + kd++]! *= T; if (R <= 1e-9) continue;
        const k = 1 - Math.exp(-R * dt); litAt(V, x, y, z); const w = T * k; r += w * V.alb[0]! * (lit5[0]! + V.sun[0]! * lit5[3]! * ph + V.amb[0]! * lit5[4]!); g += w * V.alb[1]! * (lit5[1]! + V.sun[1]! * lit5[3]! * ph + V.amb[1]! * lit5[4]!); bb += w * V.alb[2]! * (lit5[2]! + V.sun[2]! * lit5[3]! * ph + V.amb[2]! * lit5[4]!); T *= 1 - k; if (T < 0.002) { T = 0; break; }
      }
      if (kn >= 0) while (kd < KN) F.knots[kn + kd++]! *= T; col[0] = col[0]! * T + r; col[1] = col[1]! * T + g; col[2] = col[2]! * T + bb;
    }
    F.rgb[q * 3] = col[0]!; F.rgb[q * 3 + 1] = col[1]!; F.rgb[q * 3 + 2] = col[2]!;
  }
}
/** Light falling on a surface from all patches, cd/m2 x sr. `rays` shadow tests are aimed at the strongest contributors by chance. */
const acc = new Float64Array(4096);
export function irradiance(gs: Grid[], L: Lights, x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, rays: number, out: Float32Array | Float64Array): void {
  const m = L.length / LN; let R = 0, G = 0, B = 0, S = 0; for (let q = 0; q < m; q++) { const e = q * LN, dx = L[e]! - x, dy = L[e + 1]! - y, dz = L[e + 2]! - z, A = L[e + 9]!, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) + 1e-6, iso = L[e + 3]! === 0 && L[e + 4]! === 0 && L[e + 5]! === 0, c = iso ? 0.25 : -(L[e + 3]! * dx + L[e + 4]! * dy + L[e + 5]! * dz) / d, n = (nx * dx + ny * dy + nz * dz) / d, soft = 0.25 * Math.sqrt(A) / d, cn = n > soft ? n : n > -soft ? (n + soft) ** 2 / (4 * soft) : 0, w = c > 0 ? c * cn / (d2 + A / Math.PI) : 0; R += w * L[e + 6]!; G += w * L[e + 7]!; B += w * L[e + 8]!; S += w * (L[e + 6]! + L[e + 7]!); acc[q] = S; }
  let V = 1; if (S > 0 && rays > 0) { V = 0; for (let k = 0; k < rays; k++) { const u = ((r * 977.13 + k * 0.618034 + 0.31) % 1) * S; let a = 0, b = m - 1; while (a < b) { const c = (a + b) >> 1; if (acc[c]! < u) a = c + 1; else b = c; } const e = a * LN, s = Math.sqrt(L[e + 9]!), jx = ((r * 5171.7 + k * 0.7549) % 1 - 0.5) * s, jy = ((r * 8123.3 + k * 0.5698) % 1 - 0.5) * s, dx = L[e]! + jx - x, dy = L[e + 1]! + jy - y, dz = L[e + 2]! + 0.3 - z, d = Math.hypot(dx, dy, dz); if (!blocked(gs, x + nx * 0.3, y + ny * 0.3, z + nz * 0.3, dx / d, dy / d, dz / d, d * 0.97)) V += 1 / rays; } }
  out[0] = R * V; out[1] = G * V; out[2] = B * V;
}
void bil; void mix; void sat; void smooth;
