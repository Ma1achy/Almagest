// Maps a planet brings to the GPU: solved air, column pages, the billow block. Made by a worker; nothing here runs in a frame.
export type V3 = [number, number, number];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
export const lin = (...t: [number, V3][]): V3 => { const o: V3 = [0, 0, 0]; for (const [k, v] of t) for (let i = 0; i < 3; i++) o[i]! += k * v[i]!; return o; };
export const lonlat = (lo: number, la: number): V3 => { const o = lo * Math.PI / 180, a = la * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
export const eastNorth = (d: V3): [V3, V3] => { const r = Math.max(Math.hypot(d[0], d[1]), 1e-9), e: V3 = [-d[1] / r, d[0] / r, 0]; return [e, cross(d, e)]; };

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function half(x: number): number {
  f32[0] = x; const b = u32[0]!, s = b >>> 16 & 0x8000, e = (b >>> 23 & 255) - 112, m = b & 0x7fffff;
  if (e >= 31) return s | 0x7bff; if (e <= 0) return e < -10 ? s : s | (m | 0x800000) >> (14 - e); return (s | e << 10 | m >> 13) + (m >> 12 & 1);
}

/** The number a half stands for. */
export function whole(h: number): number { const e = h >> 10 & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); }

export interface AirData { raw: Float32Array; radius: number; top: number; offsets: Uint32Array; sun: Uint16Array; mean: Uint16Array; phase: Uint16Array; look: Float32Array }
/** Light is kept in 1/16 of cd/m2 and lux: sunlight, 133,000 lux, would not fit 16-bit floats. */
export const LIGHT = 1 / 16;
export const SUN = [256, 64] as const, MEAN = [128, 32] as const, PHASE = 512;
/** Reads the tables planet-clouds/export_air.py writes, and makes the small colour tables the shaders sample. */
export function readAir(file: ArrayBuffer): AirData {
  const f = new Float32Array(file.slice(0)); const [nl, nr, nat, nax, nc, nth] = [0, 1, 2, 3, 4, 5].map(i => f[i]!) as [number, number, number, number, number, number];
  if (nl !== 10) throw new Error('air tables need ten wavelengths');
  let o = 7; const take = (n: number) => { o += n; return o - n; };
  const R = take(nr), AT = take(nat), AX = take(nax), TH = take(nth), LAM = take(nl), MAT = take(nl * 3), first = o;
  const EXT = 2, SCA = EXT + nr - 1, G3 = SCA + nr - 1, COMP = G3 + nr - 1, TAU = COMP + nc * (nr - 1), M = TAU + nr * nat, GD = M + nr * nax * 3, PH = GD + nax, stride = PH + nc * nth;
  const DROP = first + nl * stride, ICE = DROP + nth; const r0 = f[R]!, top = (f[R + nr - 1]! - r0) / 1000;
  // white balance on the planet's own star, then the star's light goes into the matrix
  const E = Array.from({ length: nl }, (_, l) => f[first + l * stride]!), w = [0, 0, 0]; for (let l = 0; l < nl; l++) for (let k = 0; k < 3; k++) w[k]! += E[l]! * f[MAT + l * 3 + k]!;
  const y = 0.2126 * w[0]! + 0.7152 * w[1]! + 0.0722 * w[2]!, rgb = Array.from({ length: nl }, (_, l) => [0, 1, 2].map(k => f[MAT + l * 3 + k]! * y / w[k]! * E[l]! * LIGHT));
  for (let l = 0; l < nl; l++) for (let k = 0; k < 3; k++) f[MAT + l * 3 + k] = rgb[l]![k]!;
  const seek = (b: number, n: number, x: number): [number, number] => { let a = 0, z = n - 1; while (z - a > 1) { const m = a + z >> 1; if (f[b + m]! <= x) a = m; else z = m; } return [a, Math.min(1, Math.max(0, (x - f[b + a]!) / (f[b + z]! - f[b + a]!)))]; };
  const put = (o: Uint16Array, i: number, v: number[]) => { for (let k = 0; k < 4; k++) o[i * 4 + k] = half(v[k] ?? 1); };
  const sun = new Uint16Array(SUN[0] * SUN[1] * 4), mean = new Uint16Array(MEAN[0] * MEAN[1] * 4), rk = r0 / 1000;
  const colour = (g: (l: number) => number) => [0, 1, 2].map(k => { let s = 0; for (let l = 0; l < nl; l++) s += rgb[l]![k]! * g(l); return s; });
  for (let j = 0; j < SUN[1]; j++) for (let i = 0; i < SUN[0]; i++) {
    const z = top * (j / (SUN[1] - 1)) ** 2, r = rk + z, x = 2.02 * ((i + 0.5) / SUN[0]) ** 2 - 0.0104, h = Math.sqrt(z * (z + 2 * rk)) / r, mu = Math.min(1, x - h), s = Math.min(1, Math.max(0, (x + 0.0052) / 0.0104)), lit = s * s * (3 - 2 * s);
    const [a, fa] = seek(R, nr, r * 1000), [b, fb] = seek(AT, nat, mu);
    put(sun, j * SUN[0] + i, colour(l => { const t = first + l * stride + TAU, q = (u: number, v: number) => f[t + (a + u) * nat + b + v]!; return lit * Math.exp(-((q(0, 0) * (1 - fb) + q(0, 1) * fb) * (1 - fa) + (q(1, 0) * (1 - fb) + q(1, 1) * fb) * fa)); }).map(v => Math.max(v, 0)));
  }
  for (let j = 0; j < MEAN[1]; j++) for (let i = 0; i < MEAN[0]; i++) {
    const z = top * (j / (MEAN[1] - 1)) ** 2, q = 2 * (i + 0.5) / MEAN[0] - 1, mu = Math.sign(q) * q * q, [a, fa] = seek(R, nr, (rk + z) * 1000), [b, fb] = seek(AX, nax, mu);
    put(mean, j * MEAN[0] + i, colour(l => { const t = first + l * stride + M, g = (u: number, v: number) => f[t + ((a + u) * nax + b + v) * 3]!; return (g(0, 0) * (1 - fb) + g(0, 1) * fb) * (1 - fa) + (g(1, 0) * (1 - fb) + g(1, 1) * fb) * fa; }).map(v => Math.max(v, 0)));
  }
  const phase = new Uint16Array(PHASE * 2 * 4), white = colour(() => 1), mid = 6;
  for (let i = 0; i < PHASE; i++) {
    const [a, t] = seek(TH, nth, Math.PI * ((i + 0.5) / PHASE) ** 2), at = (b: number) => f[b + a]! * (1 - t) + f[b + a + 1]! * t;
    // all particles share the shape of their summed light, weighted by how much each scatters near the ground
    const peak = colour(l => { let s = 0, n = 0; for (let c = 1; c < nc; c++) { const q = f[first + l * stride + COMP + c * (nr - 1) + mid]!; s += q * at(first + l * stride + PH + c * nth); n += q; } return s / Math.max(n, 1e-30); }).map((v, k) => v / white[k]!);
    put(phase, i, peak); put(phase, PHASE + i, [at(DROP), at(ICE), 0]);
  }
  // reflectance given at .4 .5 .6 .7 um, straight between: a matrix from those four numbers to colour, relative to white
  const look = new Float32Array(4 * 4 + 64 * 4), node = [0.4, 0.5, 0.6, 0.7];
  for (let l = 0; l < nl; l++) { const x = f[LAM + l]!, i = x < 0.5 ? 0 : x < 0.6 ? 1 : 2, t = Math.min(1, Math.max(-0.2, (x - node[i]!) / 0.1)); for (let k = 0; k < 3; k++) { const c = rgb[l]![k]! / white[k]!; look[k * 4 + i]! += c * (1 - t); look[k * 4 + i + 1]! += c * t; look[12 + k]! += c * Math.exp(-(((x - 0.552) / 0.03) ** 2)); } }
  for (let i = 0; i < 64; i++) { const [b, t] = seek(AX, nax, i / 63 * 2 - 1); const c = colour(l => f[first + l * stride + GD + b]! * (1 - t) + f[first + l * stride + GD + b + 1]! * t); look.set(c.map(v => Math.max(v, 0)), 16 + i * 4); }
  return { raw: f, radius: rk, top, offsets: Uint32Array.of(nr, nat, nax, nc, nth, first, stride, MAT, R, AT, AX, TH, EXT, SCA, G3, COMP, TAU, M, GD, PH), sun, mean, phase, look };
}

export interface PageData { c: V3; e: V3; n: V3; texel: number; size: number; heights: Uint16Array; ext: Uint16Array; kind: Uint8Array; /** Lowest base and highest top a block, water and ice, before spreading. */ lo: Float32Array; hi: Float32Array; span: Uint16Array[]; land: Uint16Array; landSize: number }
/** Packs one exported page: 20 bytes a texel of cloud, 16 a texel of ground at half the side. */
export function readPage(file: ArrayBuffer): PageData {
  const h = new Float64Array(file, 0, 12), size = h[10]!, g = h[11]!, a = new Float32Array(file, 96, size * size * 12), b = new Float32Array(file, 96 + size * size * 48, g * g * 8), v = (i: number): V3 => [h[i]!, h[i + 1]!, h[i + 2]!];
  const heights = new Uint16Array(size * size * 4), ext = new Uint16Array(size * size * 4), kind = new Uint8Array(size * size * 4), B = 16, m = size / B, lo = new Float32Array(m * m * 2).fill(1e4), hi = new Float32Array(m * m * 2).fill(-1e4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = i * 12, q = (y >> 4) * m + (x >> 4), s = i * 4;
    heights[s] = half(a[o]!); heights[s + 1] = half(a[o + 1]!); heights[s + 2] = half(a[o + 3]!); heights[s + 3] = half(a[o + 4]!);
    ext[s] = half(a[o + 2]!); ext[s + 1] = half(a[o + 5]!); ext[s + 2] = half(a[o + 8]!); ext[s + 3] = half(a[o + 11]!);
    const c = (z: number) => Math.min(255, Math.max(0, Math.round(z * 255))); kind[s] = c(a[o + 9]!); kind[s + 1] = c(a[o + 10]!); kind[s + 2] = c(a[o + 6]! / 20.48); kind[s + 3] = c(a[o + 7]! / 20.48);
    for (let l = 0; l < 3; l++) if (a[o + l * 3 + 2]! > 0) { const w = q * 2 + +(l === 2); lo[w] = Math.min(lo[w]!, a[o + l * 3]!); hi[w] = Math.max(hi[w]!, a[o + l * 3 + 1]!); }
  }
  const land = new Uint16Array(g * g * 8); for (let i = 0; i < g * g; i++) { land.set([half(b[i * 8]! / 1000), half(b[i * 8 + 1]!), half(b[i * 8 + 2]!), half(b[i * 8 + 3]!)], i * 4); land.set([half(b[i * 8 + 4]!), half(b[i * 8 + 5]!), half(b[i * 8 + 6]!), half(b[i * 8 + 7]!)], (g * g + i) * 4); }
  return { c: v(0), e: v(3), n: v(6), texel: h[9]!, size, heights, ext, kind, lo, hi, span: [], land, landSize: g };
}

/** Makes the skip maps of a set of pages, finest first. A mean cloud top is lower than the solid tops a finer page holds, so what a finer page
 *  knows is written into every coarser one under it; then each level takes in its neighbours. */
export function skipMaps(pages: PageData[], R: number): void {
  pages.forEach((p, i) => { for (const o of pages.slice(i + 1)) { const m = p.size / 16, k = p.texel * p.size, K = o.texel * o.size;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const u = ((x + 0.5) / m - 0.5) * k / R, v = ((y + 0.5) / m - 0.5) * k / R, q = u * u + v * v; if (q > 0.99) continue; const d = lin([u, p.e], [v, p.n], [Math.sqrt(1 - q), p.c]); if (dot(d, o.c) < 0) continue;
      const X = Math.floor((dot(d, o.e) * R / K + 0.5) * m), Y = Math.floor((dot(d, o.n) * R / K + 0.5) * m); if (X < 0 || Y < 0 || X >= m || Y >= m) continue; const a = (y * m + x) * 2, b = (Y * m + X) * 2; for (let c = 0; c < 2; c++) { o.lo[b + c] = Math.min(o.lo[b + c]!, p.lo[a + c]!); o.hi[b + c] = Math.max(o.hi[b + c]!, p.hi[a + c]!); } } } });
  for (const p of pages) { p.span = []; for (let n = p.size / 16, l = p.lo, t = p.hi; n >= 4; n >>= 1) {
    const o = new Uint16Array(n * n * 4), k = n >> 1, l2 = new Float32Array(k * k * 2).fill(1e4), t2 = new Float32Array(k * k * 2).fill(-1e4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 2; c++) {
      let a = 1e4, b = -1e4; for (let j = Math.max(0, y - 1); j < Math.min(n, y + 2); j++) for (let i = Math.max(0, x - 1); i < Math.min(n, x + 2); i++) { const q = (j * n + i) * 2 + c; a = Math.min(a, l[q]!); b = Math.max(b, t[q]!); }
      const e = (y * n + x) * 4 + c * 2, q = ((y >> 1) * k + (x >> 1)) * 2 + c, w = (y * n + x) * 2 + c; o[e] = half(a); o[e + 1] = half(b); l2[q] = Math.min(l2[q]!, l[w]!); t2[q] = Math.max(t2[q]!, t[w]!); }
    p.span.push(o); l = l2; t = t2; } }
}

const hash = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b9); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return (h ^ h >>> 15) >>> 0; };
export const BLOCK = 128;
/** The repeating block of planet-clouds/noise.rs: rounded lumps and a smooth vector, 16 cells a side, signed 8 bits. 8 MB; about a second in a worker. */
export function billowBlock(): Int8Array {
  const N = BLOCK, M = 16, o = new Int8Array(N * N * N * 4), w = (a: number) => a & M - 1, s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), l = (a: number, b: number, t: number) => a + (b - a) * t, q8 = (x: number) => Math.max(-127, Math.min(127, Math.round(x * 127)));
  const pts = new Float32Array(M * M * M * 3), gr = new Float32Array(M * M * M * 9);
  for (let z = 0; z < M; z++) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = (z * M + y) * M + x, u = (h: number, k: number) => (h >>> k & 1023) / 1023, h = hash(x, y, z, 900); for (let k = 0; k < 3; k++) { pts[i * 3 + k] = u(h, k * 10); const g = hash(x, y, z, 950 + k); for (let a = 0; a < 3; a++) gr[i * 9 + k * 3 + a] = u(g, a * 10) * 2 - 1; } }
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const X = i >> 3, Y = j >> 3, Z = k >> 3, x = (i & 7) / 8, y = (j & 7) / 8, z = (k & 7) / 8; let d = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const e = ((w(Z + c) * M + w(Y + b)) * M + w(X + a)) * 3, u = a + pts[e]! - x, v = b + pts[e + 1]! - y, t = c + pts[e + 2]! - z; d = Math.min(d, u * u + v * v + t * t); }
    const e = ((k * N + j) * N + i) * 4, sx = s(x), sy = s(y), sz = s(z); o[e] = q8(0.55 - Math.sqrt(d));
    for (let a = 0; a < 3; a++) { const c = (p: number, q: number, r: number) => { const g = ((w(Z + r) * M + w(Y + q)) * M + w(X + p)) * 9 + a * 3; return gr[g]! * (x - p) + gr[g + 1]! * (y - q) + gr[g + 2]! * (z - r); }; o[e + 1 + a] = q8(0.5 * 3.52 * l(l(l(c(0, 0, 0), c(1, 0, 0), sx), l(c(0, 1, 0), c(1, 1, 0), sx), sy), l(l(c(0, 0, 1), c(1, 0, 1), sx), l(c(0, 1, 1), c(1, 1, 1), sx), sy), sz)); }
  }
  return o;
}
/** Stand-in for a body without air: the same tables, empty. */
export function airless(radius: number): AirData { return { raw: new Float32Array(16), radius, top: 1e-3, offsets: new Uint32Array(20), sun: new Uint16Array(SUN[0] * SUN[1] * 4), mean: new Uint16Array(MEAN[0] * MEAN[1] * 4), phase: new Uint16Array(PHASE * 8), look: new Float32Array(16 + 256) }; }
