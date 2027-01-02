import { once } from '../../core/memory/once';
import { atOnce } from '../../core/workers/steps';
// source: early-universe/web.py
import { TILE, type Vec3 } from '../interface';
import { defaultCosmology } from '../../core/physics/cosmology';
import type { Cosmology } from '../cosmology';
import { cos, log2, two, whole } from '../../core/math/det';
import { sphericalBessel } from './bessel';
import { addField, clear, fastLength, floats, kernels, noise, room, wavesOf, waveRoom, mark, back } from '../kernels';

export const TOP = 512, REACH = 28, REACH2 = 20;
export const COARSEST = 6, TIDE = 7;
export const spacing = (level: number) => TOP / two(level);
export const RADII = [2.5198421, 3.1748021, 4, 5.0396842] as const;
export const marginOf = (level: number) => level <= TIDE ? 23 : 20;

const PI = 3.141592653589793;
const KTOP_RAD_PER_CELL = 1.12 * PI / 2;

export function window2(k: number, band: number) {
  const x = k * 4 * spacing(band) / PI;
  if (band === 0 && x < 1) return 1;
  const a = Math.min(1, Math.abs(log2(x))), s = a * a * a * (a * (6 * a - 15) + 10), c = cos(PI / 2 * s);
  return c * c;
}
const taper = (r: number, reach: number, soft: number) => { const t = Math.max(0, Math.min(1, (reach - r) / (soft * reach))); return t * t * (3 - 2 * t); };

interface Gains { density: Float64Array; pull: Float64Array }
interface Heard { gains: Map<number, Gains>; smooth: Map<number, Float64Array[]> }
const heard = new WeakMap<Cosmology, Heard>();
function heardUnder(law: Cosmology): Heard {
  let h = heard.get(law);
  if (!h) heard.set(law, h = { gains: new Map(), smooth: new Map() });
  return h;
}
function gainsOf(law: Cosmology, band: number, n: number): Gains {
  const { gains } = heardUnder(law), key = band * 1000 + n, old = gains.get(key);
  if (old) return old;
  const wave = { j0: 0, j1: 0 };
  const h = spacing(band), nk = 600, nr = 8 * REACH;
  const g = new Float64Array(nr + 1), u = new Float64Array(nr + 1);
  for (let i = 0; i < nk; i++) {
    const f = (i + 0.5) / nk, k = PI / 2 * f * f, dk = PI * f / nk, a = Math.sqrt(law.powerMpc3(k / h) * window2(k / h, band) / (h * h * h)) * k * k * dk / (2 * PI * PI);
    if (a === 0) continue;
    for (let r = 0; r <= nr; r++) { sphericalBessel(k * r / 8, wave); g[r]! += a * wave.j0; u[r]! -= a / k * wave.j1; }
  }
  const top = Math.ceil(whole(KTOP_RAD_PER_CELL * n / (2 * PI), 2)), density = new Float64Array(top), pull = new Float64Array(top);
  for (let r = 0; r <= nr; r++) { const x = r / 8, w = taper(x, REACH, 0.35) * x * x * 4 * PI / 8 * (r === 0 || r === nr ? 1 / 3 : r % 2 ? 4 / 3 : 2 / 3); g[r]! *= w; u[r]! *= -w * h; }
  for (let i = 0; i < top; i++) {
    const q = Math.sqrt(i), k = 2 * PI / n * q;
    for (let r = 0; r <= nr; r++) { sphericalBessel(k * r / 8, wave); density[i]! += g[r]! * wave.j0; if (i) pull[i]! += u[r]! * wave.j1 / q; }
  }
  const made = { density, pull };
  gains.set(key, made);
  return made;
}

export interface Ball { reach: number; at: Int8Array; weight: Float64Array }
export const balls = once((): readonly Ball[] => RADII.map(R => {
  const m = Math.ceil(R + 0.5), at: number[] = [], weight: number[] = [];
  let sum = 0;
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++) {
    let q = 0;
    for (let a = 0; a < 512; a++) { const x = i + ((a & 7) + 0.5) / 8 - 0.5, y = j + (((a >> 3) & 7) + 0.5) / 8 - 0.5, z = k + ((a >> 6) + 0.5) / 8 - 0.5; if (x * x + y * y + z * z <= R * R) q++; }
    if (q) { at.push(i, j, k); weight.push(q); sum += q; }
  }
  return { reach: m, at: Int8Array.from(at), weight: Float64Array.from(weight, w => w / sum) };
}));
const ways: [number, number, number, number][] = [[1, 0, 0, 6 / 26], [Math.SQRT1_2, Math.SQRT1_2, 0, 12 / 26], [Math.sqrt(1 / 3), Math.sqrt(1 / 3), Math.sqrt(1 / 3), 8 / 26]];
function ballWave(b: Ball, kRadPerCell: number) {
  let s = 0;
  for (const [x, y, z, w] of ways) for (let i = 0; i < b.weight.length; i++) s += w * b.weight[i]! * cos(kRadPerCell * (x * b.at[3 * i]! + y * b.at[3 * i + 1]! + z * b.at[3 * i + 2]!));
  return s;
}
const BALL_STEPS = 48;
let ballTables: Float64Array[] | undefined;
const ballTable = () => ballTables ??= balls().map(b => Float64Array.from({ length: BALL_STEPS + 2 }, (_, i) => ballWave(b, i * KTOP_RAD_PER_CELL / BALL_STEPS)));
function smoothed(law: Cosmology, band: number, n: number) {
  const { smooth: smoothGains } = heardUnder(law), key = band * 1000 + n, old = smoothGains.get(key);
  if (old) return old;
  const g = gainsOf(law, band, n).density, made = ballTable().map(t => g.map((v, i) => { const x = 2 * PI / n * Math.sqrt(i) / KTOP_RAD_PER_CELL * BALL_STEPS, j = Math.min(BALL_STEPS, Math.floor(x)); return v * (t[j]! + (t[j + 1]! - t[j]!) * (x - j)); }));
  smoothGains.set(key, made);
  return made;
}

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
  return coarse = balls().map(b => {
    const A = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
    for (const k of ks) { const l = lap(k), v = [l, l * l, l * l * l], y = ballWave(b, k / 2) - 1, w = k < 1.2 ? 1 : 0.3; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i]![j]! += w * v[i]! * v[j]!; A[i]![3]! += w * v[i]! * y; } }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) { const f = A[j]![i]! / A[i]![i]!; for (let q = i; q < 4; q++) A[j]![q]! -= f * A[i]![q]!; }
    return A.map((r, i) => r[3]! / r[i]!);
  });
}
export interface Packed { lo: Vec3; n: number; data: Int16Array[]; scale: number[] }
export function pack(fields: number[], from: Vec3, size: number, lo: Vec3, n: number): Packed {
  const k = kernels(), out: Packed = { lo, n, data: [], scale: [] }, d = lo.map((v, i) => v - from[i]!) as Vec3, keep = mark(), count = whole(n, 3), to = room(count / 2 + 1);
  for (const f of fields) {
    const s = 32767 / (k.largest(f, size, ...d, n) || 1);
    k.pack(f, size, ...d, n, s, to);
    out.data.push(new Int16Array(k.memory.buffer, to, count).slice()); out.scale.push(Math.fround(1 / s));
  }
  back(keep);
  return out;
}
export function sample(f: Packed, c: number, x: number, y: number, z: number) {
  x -= f.lo[0]; y -= f.lo[1]; z -= f.lo[2];
  const n = f.n, i = Math.max(0, Math.min(n - 2, Math.floor(x))), j = Math.max(0, Math.min(n - 2, Math.floor(y))), k = Math.max(0, Math.min(n - 2, Math.floor(z)));
  x -= i; y -= j; z -= k;
  const d = f.data[c]!, o = (i * n + j) * n + k, nn = n * n, l = (a: number) => d[a]! + (d[a + 1]! - d[a]!) * z;
  const a = l(o), b = l(o + n), e = l(o + nn), g = l(o + nn + n), u = a + (b - a) * y, v = e + (g - e) * y;
  return (u + (v - u) * x) * f.scale[c]!;
}

export interface Region { lo: Vec3; n: number;   total: number[];   smooth: number[] }
export function region(seed: number, level: number, lo: Vec3, n: number, parent: Packed | undefined, smooth: boolean, law: Cosmology = defaultCosmology()): Region {
  clear();
  const k = kernels(), N = fastLength(n + 2 * REACH), at = Math.floor((N - n) / 2), m = Math.floor(KTOP_RAD_PER_CELL * N / (2 * PI)), size = whole(n, 3);
  const re = room(waveRoom(m)), im = room(waveRoom(m)), start = mark(), w = room(whole(N, 3));
  noise(w, lo[0] - at, lo[1] - at, lo[2] - at, N, level, seed);
  const waves = wavesOf(w, N, m, re, im);
  back(start);
  const total = Array.from({ length: 4 }, () => room(size)), balls = smooth ? RADII.map(() => room(size)) : [];
  for (const p of [...total, ...balls]) if (!parent) floats(p, size).fill(0);
  if (parent) {
    const pn = parent.n, parentCount = whole(pn, 3), keep = mark(), f = parent.data.map(() => room(parentCount)), t1 = room(pn * pn * n), t2 = room(pn * n * n), raw = room(parentCount / 2 + 1);
    const fine = (from: number, out: number) => k.refine(from, ...parent.lo, pn, ...lo, n, out, t1, t2);
    parent.data.forEach((d, c) => { new Int16Array(k.memory.buffer, raw, d.length).set(d); k.unpack(raw, d.length, parent.scale[c]!, f[c]!); fine(f[c]!, total[c]!); });
    if (smooth) {
      const l = [f[1]!, f[2]!, f[3]!], t = room(parentCount);
      k.laplacian(f[0]!, pn, l[0]!); k.laplacian(l[0]!, pn, l[1]!); k.laplacian(l[1]!, pn, l[2]!);
      coarseTerms().forEach(([a, b, c], r) => { k.blend(f[0]!, l[0]!, l[1]!, l[2]!, a!, b!, c!, parentCount, t); fine(t, balls[r]!); });
    }
    back(keep);
  }
  const g = gainsOf(law, level, N);
  addField(waves, g.density, -1, at, n, total[0]!);
  for (let a = 0; a < 3; a++) addField(waves, g.pull, a, at, n, total[a + 1]!);
  if (smooth) smoothed(law, level, N).forEach((s, r) => addField(waves, s, -1, at, n, balls[r]!));
  return { lo, n, total, smooth: balls };
}
export function parentBox(lo: Vec3, n: number): { lo: Vec3; n: number } {
  const a = lo.map(v => Math.floor(v / 2) - 6) as Vec3, b = lo.map(v => Math.floor((v + n - 1) / 2) + 7);
  return { lo: a, n: Math.max(...b.map((v, i) => v - a[i]!)) };
}

export function* aboveSteps(seed: number, level: number, lo: Vec3, n: number, law: Cosmology = defaultCosmology()): Generator<void, Packed> {
  const p = level ? parentBox(lo, n) : undefined, over = p && (yield* aboveSteps(seed, level - 1, p.lo, p.n, law));
  const packed = pack(region(seed, level, lo, n, over, false, law).total, lo, n, lo, n);
  yield;
  return packed;
}
export const above = (seed: number, level: number, lo: Vec3, n: number, law?: Cosmology): Packed => atOnce(aboveSteps(seed, level, lo, n, law));

let greenGain: { n: number; gain: Float64Array } | undefined;
export function secondOrder(r: Region, level: number): { lo: Vec3; n: number; fields: number[] } {
  const wave = { j0: 0, j1: 0 };
  const h = spacing(level), m = r.n - 4, N = fastLength(m), half = N / 2 - 1, out = m - 2 * REACH2;
  const count = whole(out, 3), fields = [0, 1, 2].map(() => room(count)), re = room(waveRoom(half)), im = room(waveRoom(half)), src = room(whole(N, 3));
  for (const f of fields) floats(f, count).fill(0);
  kernels().tides(r.total[1]!, r.total[2]!, r.total[3]!, r.n, h, src, N);
  if (greenGain?.n !== N) {
    const top = Math.ceil(3 * whole(N / 2, 2)), gain = new Float64Array(top), nr = 8 * REACH2;
    const t = Float64Array.from({ length: nr + 1 }, (_, r) => -taper(r / 8, REACH2, 0.5) / 8 * (r === 0 || r === nr ? 1 / 3 : r % 2 ? 4 / 3 : 2 / 3));
    for (let i = 1; i < top; i++) { const q = Math.sqrt(i), k = 2 * PI / N * q; for (let r = 0; r <= nr; r++) { sphericalBessel(k * r / 8, wave); gain[i]! += t[r]! * wave.j1; } gain[i]! /= q; }
    greenGain = { n: N, gain };
  }
  const w = wavesOf(src, N, half, re, im), g = greenGain.gain.map(v => v * h);
  for (let a = 0; a < 3; a++) addField(w, g, a, REACH2, out, fields[a]!);
  return { lo: r.lo.map(v => v + 2 + REACH2) as Vec3, n: out, fields };
}
export function tileBox(level: number, cell: Vec3): { lo: Vec3; n: number } {
  const m = marginOf(level);
  return { lo: cell.map(c => c * TILE - m) as Vec3, n: TILE + 2 * m };
}
