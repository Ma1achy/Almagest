// Matter at the start, and how far it moves, on the tiles of one octree.
//
// The field is a sum of octaves (bands). Band b is white noise on a lattice of
// 512 / 2^b Mpc, blurred by a kernel that reaches 28 cells and passes only waves of
// its octave: the scheme and numbers of early-universe/web.py. A tile of level L
// adds band L to what its parent tile holds, so every tile is made in one way only,
// whoever asks, and equals its neighbours along the seam to about 1e-4 of the rms.
//
// Cheaper than the Python, same answer: the kernels are round, so they are one
// table of |k|; they pass nothing above half the lattice's finest wave, so most
// of each transform is left out; smoothing is a factor on the same waves.
import { TILE, type Vec3 } from '../interface';
import { power } from '../time/cosmology';
import { cos, sin } from '../det';
import { addField, clear, fastLength, floats, kernels, noise, room, wavesOf, waveRoom, mark, back } from '../kernels';

export const TOP = 512, REACH = 28, REACH2 = 20;
/** First level whose peaks are haloes; level of the second-order pull. */
export const COARSEST = 6, TIDE = 7;
export const spacing = (level: number) => TOP / 2 ** level;
/** Radii of the smoothing ladder, cells; each step doubles the mass. The fourth is the first of the next coarser level. */
export const RADII = [2.5198421, 3.1748021, 4, 5.0396842] as const;
/** Cells a tile knows beyond its edge. The levels that make the second-order pull need three more. */
export const marginOf = (level: number) => level <= TIDE ? 23 : 20;

const PI = 3.141592653589793;
/** Highest wave kept, radians per cell: the window ends at pi/2, the kernel's cut blurs it a little. */
const KTOP = 1.12 * PI / 2;

/** Squared window of a band against wave number; the bands add up to one. */
export function window2(k: number, band: number) {
  const x = k * 4 * spacing(band) / PI;
  if (band === 0 && x < 1) return 1;
  const a = Math.min(1, Math.abs(Math.log2(x))), s = a * a * a * (a * (6 * a - 15) + 10), c = cos(PI / 2 * s);
  return c * c;
}
const taper = (r: number, reach: number, soft: number) => { const t = Math.max(0, Math.min(1, (reach - r) / (soft * reach))); return t * t * (3 - 2 * t); };
const sinc = (x: number) => x < 1e-3 ? 1 - x * x / 6 : sin(x) / x;
const j1 = (x: number) => x < 1e-2 ? x / 3 * (1 - x * x / 10) : (sin(x) / x - cos(x)) / x;

interface Gains { density: Float64Array; pull: Float64Array }
const gains = new Map<number, Gains>();
/** What a wave of |k|^2 = i (units of the torus) is multiplied by: density, and pull over |k| for each axis. */
function gainsOf(band: number, n: number): Gains {
  const key = band * 1000 + n, old = gains.get(key);
  if (old) return old;
  const h = spacing(band), nk = 600, nr = 8 * REACH;
  // kernel in space, by a sine transform of the amplitude ...
  const g = new Float64Array(nr + 1), u = new Float64Array(nr + 1);
  for (let i = 0; i < nk; i++) {
    const f = (i + 0.5) / nk, k = PI / 2 * f * f, dk = PI * f / nk, a = Math.sqrt(power(k / h) * window2(k / h, band) / (h * h * h)) * k * k * dk / (2 * PI * PI);
    if (a === 0) continue;
    for (let r = 0; r <= nr; r++) { g[r]! += a * sinc(k * r / 8); u[r]! -= a / k * j1(k * r / 8); }
  }
  // ... cut at its reach, and back to waves
  const top = Math.ceil((KTOP * n / (2 * PI)) ** 2), density = new Float64Array(top), pull = new Float64Array(top);
  for (let r = 0; r <= nr; r++) { const x = r / 8, w = taper(x, REACH, 0.35) * x * x * 4 * PI / 8 * (r === 0 || r === nr ? 1 / 3 : r % 2 ? 4 / 3 : 2 / 3); g[r]! *= w; u[r]! *= -w * h; }
  for (let i = 0; i < top; i++) {
    const q = Math.sqrt(i), k = 2 * PI / n * q;
    for (let r = 0; r <= nr; r++) { density[i]! += g[r]! * sinc(k * r / 8); if (i) pull[i]! += u[r]! * j1(k * r / 8) / q; }
  }
  const made = { density, pull };
  gains.set(key, made);
  return made;
}

/** The solid ball of early-universe: edge cells count by the part covered. Offsets and weights. */
export interface Ball { reach: number; at: Int8Array; weight: Float64Array }
export const BALLS: Ball[] = RADII.map(R => {
  const m = Math.ceil(R + 0.5), at: number[] = [], weight: number[] = [];
  let sum = 0;
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++) {
    let q = 0;
    for (let a = 0; a < 512; a++) { const x = i + ((a & 7) + 0.5) / 8 - 0.5, y = j + (((a >> 3) & 7) + 0.5) / 8 - 0.5, z = k + ((a >> 6) + 0.5) / 8 - 0.5; if (x * x + y * y + z * z <= R * R) q++; }
    if (q) { at.push(i, j, k); weight.push(q); sum += q; }
  }
  return { reach: m, at: Int8Array.from(at), weight: Float64Array.from(weight, w => w / sum) };
});
/** Mean of a function of direction over the 26 straight ways of a cube. */
const ways: [number, number, number, number][] = [[1, 0, 0, 6 / 26], [Math.SQRT1_2, Math.SQRT1_2, 0, 12 / 26], [Math.sqrt(1 / 3), Math.sqrt(1 / 3), Math.sqrt(1 / 3), 8 / 26]];
/** What a ball leaves of a wave k (radians per cell). */
function ballWave(b: Ball, k: number) {
  let s = 0;
  for (const [x, y, z, w] of ways) for (let i = 0; i < b.weight.length; i++) s += w * b.weight[i]! * cos(k * (x * b.at[3 * i]! + y * b.at[3 * i + 1]! + z * b.at[3 * i + 2]!));
  return s;
}
const BALL_STEPS = 48;
let ballTables: Float64Array[] | undefined;
const ballTable = () => ballTables ??= BALLS.map(b => Float64Array.from({ length: BALL_STEPS + 2 }, (_, i) => ballWave(b, i * KTOP / BALL_STEPS)));
const smoothGains = new Map<number, Float64Array[]>();
function smoothed(band: number, n: number) {
  const key = band * 1000 + n, old = smoothGains.get(key);
  if (old) return old;
  const g = gainsOf(band, n).density, made = ballTable().map(t => g.map((v, i) => { const x = 2 * PI / n * Math.sqrt(i) / KTOP * BALL_STEPS, j = Math.min(BALL_STEPS, Math.floor(x)); return v * (t[j]! + (t[j + 1]! - t[j]!) * (x - j)); }));
  smoothGains.set(key, made);
  return made;
}

// Smoothing of what comes from coarser bands is done on the parent's lattice, where the
// balls are small: 1 + c1 L + c2 L^2 + c3 L^3, L the round 27-point Laplacian.
const FACE = 14 / 30, EDGE = 3 / 30, CORNER = 1 / 30;
let coarse: number[][] | undefined;
function coarseTerms() {
  if (coarse) return coarse;
  const lap = (k: number) => {
    let s = 0;
    for (const [x, y, z, w] of ways) { const a = cos(k * x), b = cos(k * y), c = cos(k * z); s += w * (2 * FACE * (a + b + c) + 4 * EDGE * (a * b + b * c + a * c) + 8 * CORNER * a * b * c - 128 / 30); }
    return s;
  };
  const rows = 40, ks = Array.from({ length: rows }, (_, i) => (i + 1) / rows * PI / 2);
  return coarse = BALLS.map(b => {
    // least squares, three unknowns
    const A = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
    for (const k of ks) { const l = lap(k), v = [l, l * l, l * l * l], y = ballWave(b, k / 2) - 1, w = k < 1.2 ? 1 : 0.3; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i]![j]! += w * v[i]! * v[j]!; A[i]![3]! += w * v[i]! * y; } }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) { const f = A[j]![i]! / A[i]![i]!; for (let q = i; q < 4; q++) A[j]![q]! -= f * A[i]![q]!; }
    return A.map((r, i) => r[3]! / r[i]!);
  });
}
/** Whole numbers of 16 bits and a scale: half the memory of floats, 3e-5 of the largest value. */
export interface Packed { lo: Vec3; n: number; data: Int16Array[]; scale: number[] }
/** A block of fields that lie in the kernels' memory. */
export function pack(fields: number[], from: Vec3, size: number, lo: Vec3, n: number): Packed {
  const k = kernels(), out: Packed = { lo, n, data: [], scale: [] }, d = lo.map((v, i) => v - from[i]!) as Vec3, keep = mark(), to = room(n ** 3 / 2 + 1);
  for (const f of fields) {
    const s = 32767 / (k.largest(f, size, ...d, n) || 1);
    k.pack(f, size, ...d, n, s, to);
    out.data.push(new Int16Array(k.memory.buffer, to, n ** 3).slice()); out.scale.push(Math.fround(1 / s));
  }
  back(keep);
  return out;
}
/** Straight-line value between lattice points; p in cells of the packed lattice. */
export function sample(f: Packed, c: number, x: number, y: number, z: number) {
  x -= f.lo[0]; y -= f.lo[1]; z -= f.lo[2];
  const n = f.n, i = Math.max(0, Math.min(n - 2, Math.floor(x))), j = Math.max(0, Math.min(n - 2, Math.floor(y))), k = Math.max(0, Math.min(n - 2, Math.floor(z)));
  x -= i; y -= j; z -= k;
  const d = f.data[c]!, o = (i * n + j) * n + k, nn = n * n, l = (a: number) => d[a]! + (d[a + 1]! - d[a]!) * z;
  const a = l(o), b = l(o + n), e = l(o + nn), g = l(o + nn + n), u = a + (b - a) * y, v = e + (g - e) * y;
  return (u + (v - u) * x) * f.scale[c]!;
}

/** Fields on n^3 cells from `lo`, as places in the kernels' memory: good until the next region is made. */
export interface Region { lo: Vec3; n: number; /** density, pull x, y, z today in linear theory */ total: number[]; /** density under the four balls */ smooth: number[] }
/** Fields on [lo, lo+n)^3 cells of `level`, over what the parent level holds there. */
export function region(seed: number, level: number, lo: Vec3, n: number, parent: Packed | undefined, smooth: boolean): Region {
  clear();
  const k = kernels(), N = fastLength(n + 2 * REACH), at = Math.floor((N - n) / 2), m = Math.floor(KTOP * N / (2 * PI)), size = n ** 3;
  const re = room(waveRoom(m)), im = room(waveRoom(m)), start = mark(), w = room(N ** 3);
  noise(w, lo[0] - at, lo[1] - at, lo[2] - at, N, level, seed);
  const waves = wavesOf(w, N, m, re, im);
  back(start);
  const total = Array.from({ length: 4 }, () => room(size)), balls = smooth ? RADII.map(() => room(size)) : [];
  for (const p of [...total, ...balls]) if (!parent) floats(p, size).fill(0);
  if (parent) {
    const pn = parent.n, keep = mark(), f = parent.data.map(() => room(pn ** 3)), t1 = room(pn * pn * n), t2 = room(pn * n * n), raw = room(pn ** 3 / 2 + 1);
    const fine = (from: number, out: number) => k.refine(from, ...parent.lo, pn, ...lo, n, out, t1, t2);
    parent.data.forEach((d, c) => { new Int16Array(k.memory.buffer, raw, d.length).set(d); k.unpack(raw, d.length, parent.scale[c]!, f[c]!); fine(f[c]!, total[c]!); });
    if (smooth) {
      const l = [f[1]!, f[2]!, f[3]!], t = room(pn ** 3);
      k.laplacian(f[0]!, pn, l[0]!); k.laplacian(l[0]!, pn, l[1]!); k.laplacian(l[1]!, pn, l[2]!);
      coarseTerms().forEach(([a, b, c], r) => { k.blend(f[0]!, l[0]!, l[1]!, l[2]!, a!, b!, c!, pn ** 3, t); fine(t, balls[r]!); });
    }
    back(keep);
  }
  const g = gainsOf(level, N);
  addField(waves, g.density, -1, at, n, total[0]!);
  for (let a = 0; a < 3; a++) addField(waves, g.pull, a, at, n, total[a + 1]!);
  if (smooth) smoothed(level, N).forEach((s, r) => addField(waves, s, -1, at, n, balls[r]!));
  return { lo, n, total, smooth: balls };
}
/** What a child region [lo, lo+n) needs of its parent level: interpolation takes 3 cells, smoothing 3 more. */
export function parentBox(lo: Vec3, n: number): { lo: Vec3; n: number } {
  const a = lo.map(v => Math.floor(v / 2) - 6) as Vec3, b = lo.map(v => Math.floor((v + n - 1) / 2) + 7);
  return { lo: a, n: Math.max(...b.map((v, i) => v - a[i]!)) };
}

/** The field from the bands above the first halo level, for any box: made anew for each tile of that level. */
export function above(seed: number, level: number, lo: Vec3, n: number): Packed {
  const p = level ? parentBox(lo, n) : undefined, r = region(seed, level, lo, n, p && above(seed, level - 1, p.lo, p.n), false);
  return pack(r.total, lo, n, lo, n);
}

let greenGain: { n: number; gain: Float64Array } | undefined;
/** Second-order pull (for D2 = 1) on [lo + 22, lo + n - 22), tides beyond 20 cells dropped. */
export function secondOrder(r: Region, level: number): { lo: Vec3; n: number; fields: number[] } {
  const h = spacing(level), m = r.n - 4, N = fastLength(m), half = N / 2 - 1, out = m - 2 * REACH2;
  const fields = [0, 1, 2].map(() => room(out ** 3)), re = room(waveRoom(half)), im = room(waveRoom(half)), src = room(N ** 3);
  for (const f of fields) floats(f, out ** 3).fill(0);
  kernels().tides(r.total[1]!, r.total[2]!, r.total[3]!, r.n, h, src, N);
  if (greenGain?.n !== N) {
    // the pull of a point, x / (4 pi r^3), cut at its reach
    const top = Math.ceil(3 * (N / 2) ** 2), gain = new Float64Array(top), nr = 8 * REACH2;
    const t = Float64Array.from({ length: nr + 1 }, (_, r) => -taper(r / 8, REACH2, 0.5) / 8 * (r === 0 || r === nr ? 1 / 3 : r % 2 ? 4 / 3 : 2 / 3));
    for (let i = 1; i < top; i++) { const q = Math.sqrt(i), k = 2 * PI / N * q; for (let r = 0; r <= nr; r++) gain[i]! += t[r]! * j1(k * r / 8); gain[i]! /= q; }
    greenGain = { n: N, gain };
  }
  const w = wavesOf(src, N, half, re, im), g = greenGain.gain.map(v => v * h);
  for (let a = 0; a < 3; a++) addField(w, g, a, REACH2, out, fields[a]!);
  return { lo: r.lo.map(v => v + 2 + REACH2) as Vec3, n: out, fields };
}
/** Corner and width of a tile's own region. */
export function tileBox(level: number, cell: Vec3): { lo: Vec3; n: number } {
  const m = marginOf(level);
  return { lo: cell.map(c => c * TILE - m) as Vec3, n: TILE + 2 * m };
}
