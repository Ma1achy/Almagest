import * as det from '../../../../../../core/math/det';
import { latticeSum as gamerCellHash, latticeDebris } from '../../../../../../core/random/lattice.twin';
import { fft } from '../../../../../../core/math/fourier/fft';
// GAMER dust structure (Groeneboom & Dahle 2014, ApJ 783, 138, eq. 3).

import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../../universe/stream/names';
import { dustFrame, type DustFieldParams, type ShearFn } from '../frame';
import baked from '../../data/gamer/mean.json';
import { preparedGamerLut } from './data';

// source: Herschel Polaris Flare, structure to ~0.01 pc from 0.35 kpc in 16 octaves at lacunarity 2. Shoemake quaternion rotations.
export const GAMER_K = 16;
const gdraw = (k: number, axis: number) => randF32(0x5d057 + 500, STREAM_PHOTO_DUST, k, axis);
export const GAMER_ROTATIONS = Array.from({ length: GAMER_K }, (_, k) => {
  const u = gdraw(k, 0), a = 2 * Math.PI * gdraw(k, 1), b = 2 * Math.PI * gdraw(k, 2);
  const x = Math.sqrt(1 - u) * det.sin(a), y = Math.sqrt(1 - u) * det.cos(a);
  const z = Math.sqrt(u) * det.sin(b), w = Math.sqrt(u) * det.cos(b);
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
});
export const GAMER_LACUNARITY = Array.from({ length: GAMER_K }, (_, k) => 0.965 + 0.07 * gdraw(k, 3));
export const GAMER_OFFSETS = Array.from({ length: GAMER_K }, (_, k) => [0.6180339 * (k + 1) % 1, 0.7548777 * (k + 1) % 1, 0.5698403 * (k + 1) % 1]);

// source: measured over 4e5 uniform points (0.2700)
export const GAMER_OCTAVE_RMS = 0.27;

// source: MW calibration v2 (2026-12-16, tools/gamer-cal-gpu.ts, Edenhofer + Polaris Flare)
export interface GamerParams {
  nu: number;
  nuSmall: number;
  fBreak: number;
  alpha: number;
  floor: number;
  decay: number;
  topNu: number; topAlpha: number; topFloor: number;
  sheets?: number;
}
// source: Planck GNILC Ophiuchus (140 pc)
export const GAMER_DEFAULTS: GamerParams = { nu: 1, nuSmall: 1, fBreak: 1e9, alpha: 2, floor: 0.1, decay: 0.7, topNu: 1, topAlpha: 2, topFloor: .1 };
// source: cloud/galaxy-real 129a8dc23, the coarsest band peaks on surfaces, which seen from the side join into the long broken lanes of real discs; the finer ones peak on lines
export const GAMER_LANES: GamerParams = { nu: 1, nuSmall: 1, fBreak: 1e9, alpha: 8 / 3, floor: 0.1, decay: 0.75, topNu: .5, topAlpha: 2.5, topFloor: .15, sheets: 1 };
export const gamerBandAlpha = (g: GamerParams, b: number) => b ? g.alpha * det.pow(g.decay, b) : g.topAlpha;
export const gamerBandFloor = (g: GamerParams, b: number) => b ? g.floor : g.topFloor;
export const gamerBandOf = (g: GamerParams, b: number): GamerParams => ({ ...g, alpha: gamerBandAlpha(g, b), floor: gamerBandFloor(g, b) });
type SpectrumParams = Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak' | 'topNu' | 'sheets'>;
export const GAMER_PAIR: readonly (readonly number[])[] = [[0, 1, 2, 3]];
const LINES: readonly (readonly number[])[] = [[0, 3], [1, 2]];
export const gamerSums = (g: Pick<GamerParams, 'sheets'>, b: number) => g.sheets === undefined || b < g.sheets ? GAMER_PAIR : LINES;
// source: Kolmogorov 1941, an eddy of size l turns over in l^(2/3), so a small one gathers less of the disc's shear
export const gamerAges = (g: Pick<GamerParams, 'sheets'>, f: readonly number[]) => f.map(v => g.sheets === undefined ? 1 : det.pow(Math.max(v, 1), (-2 / 3)));
// source: ESTIMATE, cloud/galaxy-real 129a8dc23: how far the finer bands are shifted along the coarser strands (periods), and what that squeezes
export const LANE_WARP = .03, LANE_SQUEEZE = 1.2;
export const GAMER_BAND = 4;
export const GAMER_BANDS = 4;

export { gamerCellHash };
export const gamerHash = (x: number, y: number, z: number) => latticeDebris(x, y, z, 0);

export function gamerNoise(px: number, py: number, pz: number) {
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  const fx = px - ix, fy = py - iy, fz = pz - iz;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const ux = fade(fx), uy = fade(fy), uz = fade(fz);
  let n = 0;
  for (let c = 0; c < 8; c++) {
    const ox = c & 1, oy = (c >> 1) & 1, oz = (c >> 2) & 1;
    const w = (ox ? ux : 1 - ux) * (oy ? uy : 1 - uy) * (oz ? uz : 1 - uz);
    const h = gamerHash(ix + ox, iy + oy, iz + oz);
    const r = Math.imul(h >>> 2, 0x55555556) >>> 0;
    const dx = fx - ox, dy = fy - oy, dz = fz - oz;
    const a = r >= 0x80000000 ? dy : dx;
    const b = r < 0x40000000 ? dy : dz;
    n += w * (((h & 1) ? -a : a) + ((h & 2) ? -b : b));
  }
  return n;
}

export function gamerFrequencies(ratio: number) {
  const f: number[] = [];
  let v = 1;
  for (let k = 0; k < GAMER_K; k++) { f.push(v); v *= ratio * GAMER_LACUNARITY[k]!; }
  return f;
}

export function gamerSpectrum(g: SpectrumParams, ratio: number) {
  const f = gamerFrequencies(ratio);
  const a = f.map((v, k) => k < GAMER_BAND ? det.pow(v, -g.topNu) : v <= g.fBreak ? det.pow(v, -g.nu) : det.pow(g.fBreak, -g.nu) * det.pow((v / g.fBreak), -g.nuSmall));
  const total = Math.sqrt(a.reduce((s, v) => s + v * v, 0)) * GAMER_OCTAVE_RMS;
  const band = a.map((v, k) => {
    const b = k - k % GAMER_BAND, own = gamerSums(g, b / GAMER_BAND).find(sum => sum.includes(k - b))!;
    return v / (det.hypot(...own.map(j => a[b + j]!)) * GAMER_OCTAVE_RMS);
  });
  return { f, a, total, band };
}

export function gamerResolve(width: number) {
  const t = Math.min(1, Math.max(0, (width - 0.25) / 0.25));
  return 1 - t * t * (3 - 2 * t);
}

export function gamerDrive(band: number, r: number, [full, core]: readonly [number, number], frequency: number) {
  if (band > 0 || r >= full) return 1;
  const t = Math.min(1, Math.max(0, 1 / (Math.max(core + (1 - core) * r / full, .25) * frequency) - 1));
  return 1 - t * t * (3 - 2 * t);
}

export const GAMER_PATH = -.1;
export interface Drawn { at: readonly [number, number, number]; inner: number; stretch: number }
export const gamerBoth = (x: number, y: number, came: number, apart: number) =>
  (Math.sqrt(came) * x + Math.sqrt(1 - came) * y) / Math.sqrt(1 + 2 * det.exp(-6.6 * apart) * Math.sqrt(came * (1 - came)));
export interface GamerSample { zr: number; su: number }

// source: Independent octave variances add, with unresolved share 1 − w².
export function gamerSum(p: DustFieldParams, g: GamerParams, world: readonly [number, number, number], footprint: number, shear?: ShearFn, drawn?: Drawn): GamerSample[] {
  const lanes = g.sheets !== undefined, { spectrum: { f, band }, ages } = keptFor(g, p.ratio), whole = dustFrame(p, world, shear);
  const here = drawn && drawn.inner > 0 && !lanes ? drawn : undefined, now = here ? dustFrame(p, here.at, shear).q : whole.q, radius = det.hypot(world[0], world[1]);
  const samples: GamerSample[] = [];
  let moved: readonly [number, number, number] = [0, 0, 0];
  for (let b = 0; b < GAMER_BANDS; b++) {
    const sums = gamerSums(g, b), shift: number[] = [], squeeze = lanes && b ? LANE_SQUEEZE : 1;
    let square = 0, share = 0;
    for (const own of sums) {
      let sum = 0, unresolved = 0, driven = 0;
      for (const j of own) {
        const k = b * GAMER_BAND + j, { q: still, stretch } = lanes ? dustFrame(p, world, shear, ages[k]!) : whole;
        const q = lanes ? [still[0] + moved[0], still[1] + moved[1], still[2] + moved[2]] as const : still;
        const scale = f[k]! / p.topPeriod, came = here ? gamerResolve(here.inner * stretch * scale) : 1;
        const w = gamerResolve(footprint * stretch * squeeze * scale * (here ? 1 + came * (here.stretch - 1) : 1)) * (p.depth ? det.pow((1 + p.depth * scale), GAMER_PATH) : 1);
        const ak = band[k]! * (b || !p.drive ? 1 : gamerDrive(b, radius, p.drive, f[k]!));
        driven += ak * ak;
        unresolved += (1 - w * w) * ak * ak;
        if (w <= 0) continue;
        sum += w * ak * (came >= 1 ? octave(q, k, scale, p.phase) : came <= 0 ? octave(now, k, scale, p.phase) :
          gamerBoth(octave(q, k, scale, p.phase), octave(now, k, scale, p.phase), came, q.reduce((s, v, i) => s + det.whole(((v - now[i]!) * scale), 2), 0)));
      }
      const z = sum / Math.sqrt(driven) / GAMER_OCTAVE_RMS;
      square += z * z;
      share += unresolved / driven / sums.length;
      shift.push(z * LANE_WARP * p.topPeriod / f[b * GAMER_BAND]!);
    }
    samples.push({ zr: Math.sqrt(square), su: Math.min(1, Math.sqrt(share)) });
    if (lanes) moved = laneShift(moved, shift[0]!, shift[1] ?? 0);
  }
  return samples;
}
export const laneShift = (moved: readonly [number, number, number], first: number, second: number) =>
  [moved[0] + .36 * first + .8 * second, moved[1] + .48 * first - .6 * second, moved[2] + .8 * first] as const;

function octave(q: readonly [number, number, number], k: number, scale: number, phase: DustFieldParams['phase']) {
  const r = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!;
  return gamerNoise(
    (r[0]! * q[0] + r[1]! * q[1] + r[2]! * q[2]) * scale + 17 * o[0]! + 31 * phase[0],
    (r[3]! * q[0] + r[4]! * q[1] + r[5]! * q[2]) * scale + 17 * o[1]! + 31 * phase[1],
    (r[6]! * q[0] + r[7]! * q[1] + r[8]! * q[2]) * scale + 17 * o[2]! + 31 * phase[2]);
}

export const gamerT = (r: number, g: GamerParams) => det.pow((g.floor * g.floor + r * r), (-0.5 * g.alpha));

export function gamerG(r: number, su: number, g: GamerParams, sums: number = GAMER_PAIR.length) {
  if (su < 1e-4) return gamerT(r, g);
  const a = g.alpha / 2, dt = .2; let sum = 0, unit = 0;
  for (let t = -20; t < det.log(40) - 2 * det.log(g.floor); t += dt) {
    const s = det.exp(t), w = det.exp(a * t - s * g.floor * g.floor), wide = 1 / (1 + 2 * s * su * su);
    unit += w; sum += w * det.pow(wide, (sums / 2)) * det.exp(-s * r * r * wide);
  }
  return sum / unit * det.pow(g.floor, -g.alpha);
}

export const LUT_N = 64, LUT_NA = GAMER_BANDS, LUT_ZMAX = 8;
const ZG = 10, NG = 4001, DG = 2 * ZG / (NG - 1);
export const GAMER_FINE_GRID = { ZG, NG, DG } as const;
export const RADIAL_SAMPLES = 601, RADIAL_SCALE = ZG / det.whole((RADIAL_SAMPLES - 1), 2);
const rowSigma = (j: number, n = LUT_N) => j / (n - 1);

export function gamerRow(g: GamerParams, su: number, sums: number = GAMER_PAIR.length) {
  if (su < 1e-4) return Float64Array.from({ length: RADIAL_SAMPLES }, (_, i) => det.log(gamerT(i * i * RADIAL_SCALE, g)));
  const amount: number[] = [], sharp: number[] = [], a = g.alpha / 2, dt = .2; let unit = 0;
  for (let t = -20; t < det.log(40) - 2 * det.log(g.floor); t += dt) {
    const s = det.exp(t), w = det.exp(a * t - s * g.floor * g.floor), wide = 1 / (1 + 2 * s * su * su);
    unit += w; amount.push(w * det.pow(wide, (sums / 2))); sharp.push(s * wide);
  }
  const top = det.pow(g.floor, -g.alpha), m = amount.length;
  return Float64Array.from({ length: RADIAL_SAMPLES }, (_, i) => {
    const r = i * i * RADIAL_SCALE, r2 = r * r; let sum = 0;
    for (let k = 0; k < m; k++) { const x = sharp[k]! * r2; if (x > 745) break; sum += amount[k]! * det.exp(-x); }
    return det.log(sum / unit * top);
  });
}
const gridAt = (row: Float64Array, r: number) => {
  const x = Math.min(RADIAL_SAMPLES - 1, Math.sqrt(Math.abs(r) / RADIAL_SCALE)), i = Math.min(RADIAL_SAMPLES - 2, Math.floor(x));
  return row[i]! + (x - i) * (row[i + 1]! - row[i]!);
};

const OCT_DN = 0.002, OCT_MAX = 1.6, OCT_BINS = Math.round(2 * OCT_MAX / OCT_DN);
let octaveCdf: Float64Array | null = null;
export function gamerOctaveCdf() {
  if (octaveCdf) return octaveCdf;
  const h = new Float64Array(OCT_BINS);
  let seed = 0x2545f491;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / det.whole(2, 32));
  const count = 1 << 22;
  for (let i = 0; i < count; i++) {
    const v = gamerNoise(997 * rnd(), 997 * rnd(), 997 * rnd());
    for (const x of [v, -v]) h[Math.min(OCT_BINS - 1, Math.max(0, Math.floor((x + OCT_MAX) / OCT_DN)))]! += 0.5;
  }
  const c = new Float64Array(OCT_BINS + 1);
  for (let i = 0; i < OCT_BINS; i++) c[i + 1] = c[i]! + h[i]! / count;
  octaveCdf = c;
  return c;
}
const octaveCdfAt = (c: Float64Array, x: number) => {
  const y = (Math.min(OCT_MAX, Math.max(-OCT_MAX, x)) + OCT_MAX) / OCT_DN, i = Math.min(OCT_BINS - 1, Math.floor(y));
  return c[i]! + (y - i) * (c[i + 1]! - c[i]!);
};

const FFT_N = 8192;
export function gamerSumDensity(c: number[]) {
  const cdf = gamerOctaveCdf();
  const pr = new Float64Array(FFT_N), pi = new Float64Array(FFT_N);
  pr[0] = 1;
  fft(pr, pi, false);
  const half = (NG - 1) / 2;
  for (const ck of c) {
    if (!(ck > 0)) continue;
    const kr = new Float64Array(FFT_N), ki = new Float64Array(FFT_N);
    const reach = Math.min(half, Math.ceil(ck * OCT_MAX / DG) + 1);
    for (let i = -reach; i <= reach; i++) {
      const m = octaveCdfAt(cdf, (i + 0.5) * DG / ck) - octaveCdfAt(cdf, (i - 0.5) * DG / ck);
      kr[(i + FFT_N) % FFT_N] = m;
    }
    fft(kr, ki, false);
    for (let i = 0; i < FFT_N; i++) { const r = pr[i]! * kr[i]! - pi[i]! * ki[i]!; pi[i] = pr[i]! * ki[i]! + pi[i]! * kr[i]!; pr[i] = r; }
  }
  fft(pr, pi, true);
  for (let i = 0; i < pr.length; i++) {
    pr[i] = pr[i]! / pr.length;
    pi[i] = pi[i]! / pr.length;
  }
  const out = new Float64Array(NG);
  let s = 0;
  for (let i = 0; i < NG; i++) { out[i] = Math.max(0, pr[(i - half + FFT_N) % FFT_N]!); s += out[i]!; }
  for (let i = 0; i < NG; i++) out[i] = out[i]! / (s * DG);
  return out;
}

export function gamerLengthMass(sums: number[][]) {
  const [p, second] = sums.map(gamerSumDensity) as [Float64Array, Float64Array], out = new Float64Array(RADIAL_SAMPLES), half = (NG - 1) / 2;
  if (!second) {
    for (let i = 0; i <= half; i++) for (const [z, m] of i ? [[(i - .25) * DG, 1], [(i + .25) * DG, 1]] as const : [[.125 * DG, .5], [.375 * DG, .5]] as const)
      out[Math.min(RADIAL_SAMPLES - 1, Math.round(Math.sqrt(z / RADIAL_SCALE)))]! += m * p[half + i]! * DG;
    return out;
  }
  const q = second;
  const cum = new Float64Array(half + 2);
  for (let i = 0; i <= half; i++) cum[i + 1] = cum[i]! + (i ? 2 : 1) * q[half + i]! * DG;
  const below = (z: number) => {
    const x = z / DG + .5, i = Math.min(half, Math.floor(x));
    return x < 1 ? 2 * (x - .5) * cum[1]! : Math.min(1, cum[i]! + Math.min(1, x - i) * (cum[i + 1]! - cum[i]!));
  };
  for (let i = 0; i <= half; i++) {
    const mass = (i ? 2 : 1) * p[half + i]! * DG, z = i * DG;
    if (mass < 1e-12) continue;
    let last = 0;
    for (let k = Math.max(0, Math.floor(Math.sqrt(z / RADIAL_SCALE) - .5)); k < RADIAL_SAMPLES && last < 1 - 1e-9; k++) {
      const edge = det.whole((k + .5), 2) * RADIAL_SCALE, c = k === RADIAL_SAMPLES - 1 ? 1 : edge > z ? below(Math.sqrt(edge * edge - z * z)) : 0;
      out[k]! += mass * (c - last); last = c;
    }
  }
  return out;
}

export function gamerWeights(g: SpectrumParams, ratio: number, band: number, fp: number) {
  const sp = gamerSpectrum(g, ratio); let unresolved = 0;
  const parts = gamerSums(g, band), sums = parts.map(pair => pair.map(j => {
    const k = band * GAMER_BAND + j, w = gamerResolve(fp * sp.f[k]!), a = sp.band[k]! * GAMER_OCTAVE_RMS;
    unresolved += (1 - w * w) * a * a / parts.length;
    return w * sp.band[k]!;
  }));
  return { sums, su: Math.min(1, Math.sqrt(unresolved)) };
}
function gamerResolvedMass(g: SpectrumParams, ratio: number, band: number, n = LUT_N) {
  return Array.from({ length: n }, (_, j) => {
    let lo = -9, hi = 4;
    for (let it = 0; it < 60; it++) { const mid = 0.5 * (lo + hi); if (gamerWeights(g, ratio, band, det.pow10(mid)).su < rowSigma(j, n)) lo = mid; else hi = mid; }
    return gamerLengthMass(gamerWeights(g, ratio, band, det.pow10((0.5 * (lo + hi)))).sums);
  });
}

export class GamerTable {
  private rows: (Float64Array | undefined)[] = [];
  private means?: Float64Array;
  constructor(private g: GamerParams, private ratio: number, private band: number) {}
  row(j: number) { return this.rows[j] ??= gamerRow(this.g, rowSigma(j), gamerSums(this.g, this.band).length); }
  get mass() {
    const { g, ratio, band } = this, key = `${g.nu}|${g.nuSmall}|${g.fBreak}|${g.topNu}|${ratio}|${band}|${g.sheets ?? ''}`;
    let mass = massCache.get(key);
    if (!mass) massCache.set(key, mass = gamerResolvedMass(g, ratio, band, LUT_N));
    return mass;
  }
  // source: measured over 4e6 noise reads
  measured() { return this.mass.map((mass, j) => this.row(j).reduce((s, v, i) => s + mass[i]! * det.exp(v), 0)); }
  get lnMean() { return this.means ??= Float64Array.from(bakedMean(this.g, this.ratio, this.band) ?? this.measured(), det.log); }
}
export const gamerMeanKey = (g: GamerParams, ratio: number) => [g.nu, g.nuSmall, g.fBreak, g.topNu, g.alpha, g.floor, ratio, ...g.sheets === undefined ? [] : [g.sheets]].join('|');
const bakedMean = (g: GamerParams, ratio: number, band: number) => baked.mean[[band, GAMER_BANDS + band].find(at => baked.of[at] === gamerMeanKey(g, ratio)) ?? -1];
const massCache = new Map<string, Float64Array[]>();
const tables = new Map<string, GamerTable>();
export function gamerTable(g: GamerParams, ratio = 2, band = 0): GamerTable {
  const key = `${gamerMeanKey(g, ratio)}|${band}`;
  let t = tables.get(key);
  if (!t) tables.set(key, t = new GamerTable(g, ratio, band));
  return t;
}

export const gamerLogPhi = (s: GamerSample, g: GamerParams, ratio = 2, band = 0) => lnPhi(gamerTable(g, ratio, band), s);
function lnPhi(t: GamerTable, s: GamerSample) {
  const n = LUT_N, y = Math.min(n - 1, Math.max(0, s.su * (n - 1))), j = Math.min(n - 2, Math.floor(y)), f = y - j, ln = t.lnMean;
  const a = gridAt(t.row(j), s.zr) - ln[j]!, b = gridAt(t.row(j + 1), s.zr) - ln[j + 1]!;
  return a + f * (b - a);
}

let kept: { g: GamerParams; of: string; ratio: number; spectrum: ReturnType<typeof gamerSpectrum>; ages: number[]; tables: GamerTable[] } | undefined;
function keptFor(g: GamerParams, ratio: number) {
  if (kept?.g === g && kept.ratio === ratio && (g === GAMER_DEFAULTS || g === GAMER_LANES || kept.of === JSON.stringify(g))) return kept;
  return kept = {
    g, of: JSON.stringify(g), ratio, spectrum: gamerSpectrum(g, ratio), ages: gamerAges(g, gamerFrequencies(ratio)),
    tables: Array.from({ length: GAMER_BANDS }, (_, b) => gamerTable(gamerBandOf(g, b), ratio, b))
  };
}

export function gamerPhi(s: GamerSample | GamerSample[], g: GamerParams, ratio = 2) {
  const { tables } = keptFor(g, ratio);
  return det.exp(Array.isArray(s) ? s.reduce((t, x, b) => t + lnPhi(tables[b]!, x), 0) : lnPhi(tables[0]!, s));
}

export const gamerMean = (g: GamerParams) => gamerG(0, 1, g);

export function f16Round(x: number) {
  if (x === 0 || !Number.isFinite(x)) return x;
  const e = Math.max(Math.floor(det.log2(Math.abs(x))), -14);
  const q = det.pow2((e - 10));
  return Math.round(x / q) * q;
}
export function gamerLutRowRead(row: ArrayLike<number>, zr: number, n = LUT_N) {
  const u = Math.sqrt(Math.min(Math.abs(zr), LUT_ZMAX) / LUT_ZMAX);
  const x = Math.min(n - 1, Math.max(0, u * n - 0.5)), i = Math.min(n - 2, Math.floor(x));
  return row[i]! + (x - i) * (row[i + 1]! - row[i]!);
}
export function rowReadMean(row: ArrayLike<number>, mass: Float64Array, n: number) {
  let s = 0;
  for (let i = 0; i < RADIAL_SAMPLES; i++) if (mass[i]! > 0) s += mass[i]! * det.exp(gamerLutRowRead(row, i * i * RADIAL_SCALE, n));
  return s;
}
export function gamerLut(g: GamerParams, ratio = 2, n = LUT_N, na = LUT_NA) {
  return preparedGamerLut(g, ratio, n, na) ?? computeGamerLut(g, ratio, n, na);
}

export function computeGamerLut(g: GamerParams, ratio: number, n: number, na: number) {
  const out = new Float32Array(4 * n * n * na);
  for (let k = 0; k < na; k++) {
    const t = gamerTable(gamerBandOf(g, k), ratio, k);
    for (let j = 0; j < n; j++) {
      const row = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, zr = LUT_ZMAX * u * u;
        row[i] = f16Round(gridAt(t.row(j), zr) - t.lnMean[j]!);
      }
      for (let it = 0; it < 3 && j < n - 1; it++) {
        const c = det.log(rowReadMean(row, t.mass[j]!, n));
        for (let i = 0; i < n; i++) row[i] = f16Round(row[i]! - c);
      }
      for (let i = 0; i < n; i++) out[4 * (i + n * (j + n * k))] = row[i]!;
    }
  }
  return out;
}

export function gamerLutCoord(s: GamerSample, band: number) {
  return [Math.sqrt(Math.min(Math.abs(s.zr), LUT_ZMAX) / LUT_ZMAX), (s.su * (LUT_N - 1) + 0.5) / LUT_N, (band + 0.5) / LUT_NA] as const;
}
