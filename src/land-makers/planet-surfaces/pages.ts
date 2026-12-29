// Surface pages: one page covers a column of octree cells of the body, in the cube sector where that axis leads.
import { type V3, dot, fromSector, len, scale, sector, su, sv, clamp } from './core.ts';
import { CHANNELS, type Out, Patch } from './height.ts';
import { FIELDS, type World, macro, prepare } from './worlds.ts';

export const SIZE = 64, STORE = SIZE + 3;                      // texels a side; one apron before, two after, for cubic reads
export const HMAX = 0;
export interface Page { h: Float32Array; c: Float32Array; hi: number; lo: number; step: number; u0: number; v0: number; /** highest point of blocks of 1, 2, 4 .. 64 texels, made when first asked for */ max?: Float32Array[] }
export const texelAt = (w: World, level: number) => 2 * w.R / (2 ** level * SIZE);
export const levelFor = (w: World, texel: number) => Math.log2(2 * w.R / (SIZE * texel));

export function bake(w: World, f: number, level: number, i: number, j: number): Page {
  prepare(w);
  const step = 2 / (2 ** level * SIZE), u0 = -1 + i * SIZE * step, v0 = -1 + j * SIZE * step, texel = step * w.R;
  const h = new Float32Array(STORE * STORE), c = new Float32Array(STORE * STORE * CHANNELS), out: Out = { h: 0, c: new Float64Array(CHANNELS) };
  const at = (x: number, y: number): V3 => {
    let u = u0 + x * step, v = v0 + y * step; const q = u * u + v * v;
    if (q > 0.98) { const k = Math.sqrt(0.98 / q); u *= k; v *= k; }        // corners past the sector's edge are never read
    return fromSector(f, u, v);
  };
  const mid = at(SIZE / 2, SIZE / 2), rad = 1.06 * w.R * Math.max(...[[-1, -1], [-1, SIZE + 1], [SIZE + 1, -1], [SIZE + 1, SIZE + 1]].map(([x, y]) => { const q = at(x!, y!); return Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]); }));
  const patch = new Patch(w, mid, rad, texel);
  // large-scale fields: on every texel for coarse pages, else a 9 x 9 grid read with cubics
  const coarse = texel * SIZE > w.R / 160, M = 8, K = M + 3, grid = new Float64Array(K * K * FIELDS), m = new Float64Array(FIELDS);
  if (!coarse) for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) macro(w, at((a - 1) * SIZE / M, (b - 1) * SIZE / M), grid, (b * K + a) * FIELDS);
  // layers whose shortest wave is many texels long are asked for on the same grid
  const slow = !coarse && patch.broad(at(0, 0), m, true) !== null ? new Float64Array(K * K) : null; if (slow) for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) { for (let k = 0; k < FIELDS; k++) m[k] = grid[(b * K + a) * FIELDS + k]!; slow[b * K + a] = patch.broad(at((a - 1) * SIZE / M, (b - 1) * SIZE / M), m)!; }
  let hi = -1e30, lo = 1e30;
  const BL = 9;                                                  // work in blocks, each with its own short lists
  for (let by = 0; by < STORE; by += BL) for (let bx = 0; bx < STORE; bx += BL) {
    const q0 = at(bx - 1 + BL / 2, by - 1 + BL / 2); let br = 0; for (const [a, b] of [[0, 0], [BL, 0], [0, BL], [BL, BL]]) { const e = at(bx - 1 + a!, by - 1 + b!); br = Math.max(br, Math.hypot(e[0] - q0[0], e[1] - q0[1], e[2] - q0[2])); }
    patch.focus(q0, br * w.R * 1.02);
  for (let y = by; y < Math.min(by + BL, STORE); y++) for (let x = bx; x < Math.min(bx + BL, STORE); x++) {
    const d = at(x - 1, y - 1);
    if (coarse) macro(w, d, m);
    else {
      const gx = (x - 1) * M / SIZE + 1, gy = (y - 1) * M / SIZE + 1, a = clamp(Math.floor(gx), 1, K - 3), b = clamp(Math.floor(gy), 1, K - 3), wx = cubic(gx - a), wy = cubic(gy - b);
      m.fill(0);
      for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const z = wx[p]! * wy[q]!, o = ((b + q - 1) * K + a + p - 1) * FIELDS; for (let k = 0; k < FIELDS; k++) m[k]! += z * grid[o + k]!; }
      if (slow) { let v = 0; for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) v += wx[p]! * wy[q]! * slow[(b + q - 1) * K + a + p - 1]!; patch.known = v; }
      for (let k = 1; k < FIELDS; k++) if (k !== 2 && !(k === 5 && w.kind === 'moon') && m[k]! < 0) m[k] = 0;
      if (m[6]! > 1) m[6] = 1; if (m[7]! > 1) m[7] = 1; if (m[5]! > 1) m[5] = 1;
    }
    patch.at(d, m, out);
    const o = y * STORE + x; h[o] = out.h; c.set(out.c, o * CHANNELS); if (out.h > hi) hi = out.h; if (out.h < lo) lo = out.h;
  } }
  return { h, c, hi, lo, step, u0, v0 };
}
/** Catmull-Rom weights. */
export function cubic(t: number): [number, number, number, number] {
  const t2 = t * t, t3 = t2 * t;
  return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2];
}

export class Surface {
  w: World; memo: Map<number, Page>[] = []; lastLevel = -1; baked = 0; reads = 0; limit: number; last: Page | null = null; lastKey = -1;
  constructor(w: World, limit = 1500) { this.w = prepare(w); this.limit = limit; }
  page(f: number, level: number, i: number, j: number): Page {
    const key = (j * 33554432 + i) * 6 + f;                   // exact in a double to level 24
    if (key === this.lastKey && level === this.lastLevel) return this.last!;
    const memo = this.memo[level] ??= new Map<number, Page>();
    let p = memo.get(key);
    if (!p) {
      p = bake(this.w, f, level, i, j); this.baked++;
      if (memo.size >= this.limit) { let n = this.limit >> 2; for (const q of memo.keys()) { memo.delete(q); if (--n <= 0) break; } }
      memo.set(key, p);
    }
    this.lastLevel = level;
    this.last = p; this.lastKey = key; return p;
  }
  /** Height at a point (any length) with texels of this size; blends the two nearest levels. */
  height(p: V3, texel: number): number {
    const l = clamp(levelFor(this.w, texel), 0, 24), a = Math.floor(l), t = l - a;
    return t < 0.02 ? this.read(p, a) : (1 - t) * this.read(p, a) + t * this.read(p, a + 1);
  }
  read(p: V3, level: number): number {
    this.reads++;
    const r = len(p), d: V3 = [p[0] / r, p[1] / r, p[2] / r], f = sector(d), s = 2 ** level * SIZE / 2, x = (su + 1) * s, y = (sv + 1) * s, i = Math.floor(x / SIZE), j = Math.floor(y / SIZE);
    const g = this.page(f, level, i, j), a = x - i * SIZE, b = y - j * SIZE, ia = Math.min(a | 0, SIZE - 1), ib = Math.min(b | 0, SIZE - 1), fa = a - ia, fb = b - ib, o = (ib + 1) * STORE + ia + 1, h = g.h;
    return (h[o]! * (1 - fa) + h[o + 1]! * fa) * (1 - fb) + (h[o + STORE]! * (1 - fa) + h[o + STORE + 1]! * fa) * fb;
  }
  /** Highest ground in the block of 2^k texels that holds a point, and in `span` how far the ray stays in it. */
  span = 0;
  block(p: V3, r: number, dir: V3, level: number, k: number): number {
    // above a whole page: the page of a coarser level, with room for what it leaves out
    let spare = 0; if (k > 6) { const up = Math.min(k - 6, level); level -= up; k = 6; spare = 0.35 * up * texelAt(this.w, level) / (1 + 0.5 * up); }
    const d: V3 = [p[0] / r, p[1] / r, p[2] / r], f = sector(d), s = 2 ** level * SIZE / 2, U = su, V = sv, x = (U + 1) * s, y = (V + 1) * s, i = Math.floor(x / SIZE), j = Math.floor(y / SIZE), g = this.page(f, level, i, j), a = x - i * SIZE, b = y - j * SIZE; this.reads++;
    let M = g.max; if (!M) { const m0 = new Float32Array(SIZE * SIZE); for (let q = 0; q < SIZE; q++) for (let e = 0; e < SIZE; e++) { const o = (q + 1) * STORE + e + 1, h = g.h; m0[q * SIZE + e] = Math.max(h[o]!, h[o + 1]!, h[o + STORE]!, h[o + STORE + 1]!); } M = g.max = [m0]; for (let n = SIZE >> 1; n >= 1; n >>= 1) { const l = M[M.length - 1]!, m = new Float32Array(n * n), w = 2 * n; for (let q = 0; q < n; q++) for (let e = 0; e < n; e++) { const o = 2 * q * w + 2 * e; m[q * n + e] = Math.max(l[o]!, l[o + 1]!, l[o + w]!, l[o + w + 1]!); } M.push(m); } }
    const S = 1 << k, n = SIZE >> k, A = Math.min((a / S) | 0, n - 1), B = Math.min((b / S) | 0, n - 1);
    // speed of the ray over the page, texels a metre: the change of its direction from the middle
    const w = dir[0] * d[0] + dir[1] * d[1] + dir[2] * d[2], iu = f < 2 ? 1 : f < 4 ? 2 : 0, iv = f < 2 ? 2 : f < 4 ? 0 : 1, va = (dir[iu]! - w * U) * s / r, vb = (dir[iv]! - w * V) * s / r, ta = va > 0 ? ((A + 1) * S - a) / va : va < 0 ? (A * S - a) / va : 1e30, tb = vb > 0 ? ((B + 1) * S - b) / vb : vb < 0 ? (B * S - b) / vb : 1e30;
    this.span = Math.max(Math.min(ta, tb, r * 0.08), 0) + 0.02 / Math.max(Math.hypot(va, vb), 1e-9); return M[k]![B * n + A]! + spare;
  }
  /** Slope of the ground over one texel of a level, without jumps from texel to texel. */
  slope(p: V3, level: number): number {
    const r = len(p), d: V3 = [p[0] / r, p[1] / r, p[2] / r], f = sector(d), s = 2 ** level * SIZE / 2, x = (su + 1) * s, y = (sv + 1) * s, i = Math.floor(x / SIZE), j = Math.floor(y / SIZE), g = this.page(f, level, i, j), h = g.h, X = x - i * SIZE + 1, Y = y - j * SIZE + 1; this.reads += 4;
    const at = (a: number, b: number) => { const q = clamp(a | 0, 0, STORE - 2), e = clamp(b | 0, 0, STORE - 2), u = a - q, v = b - e, o = e * STORE + q; return (h[o]! * (1 - u) + h[o + 1]! * u) * (1 - v) + (h[o + STORE]! * (1 - u) + h[o + STORE + 1]! * u) * v; };
    return Math.hypot(at(X + 0.5, Y) - at(X - 0.5, Y), at(X, Y + 0.5) - at(X, Y - 0.5)) / texelAt(this.w, level);
  }
  /** Channels, blended over both levels, into out. */
  channels(p: V3, texel: number, out: Float64Array): void {
    const l = clamp(levelFor(this.w, texel), 0, 24), a = Math.floor(l), t = l - a, r = len(p), d: V3 = [p[0] / r, p[1] / r, p[2] / r], f = sector(d), U = su, V = sv;
    out.fill(0);
    for (let n = 0; n < 2; n++) {
      const wt = t < 0.02 ? 1 - n : t > 0.98 ? n : n ? t : 1 - t; if (wt === 0) continue;       // the two always sum to one
      const s = 2 ** (a + n) * SIZE / 2, x = (U + 1) * s, y = (V + 1) * s, i = Math.floor(x / SIZE), j = Math.floor(y / SIZE), g = this.page(f, a + n, i, j), X = x - i * SIZE, Y = y - j * SIZE, ia = Math.min(X | 0, SIZE - 1), ib = Math.min(Y | 0, SIZE - 1), fa = X - ia, fb = Y - ib, o = ((ib + 1) * STORE + ia + 1) * CHANNELS, S = STORE * CHANNELS;
      for (let k = 0; k < CHANNELS; k++) out[k]! += wt * ((g.c[o + k]! * (1 - fa) + g.c[o + CHANNELS + k]! * fa) * (1 - fb) + (g.c[o + S + k]! * (1 - fa) + g.c[o + S + CHANNELS + k]! * fa) * fb);
    }
  }
}
void scale; void dot;
