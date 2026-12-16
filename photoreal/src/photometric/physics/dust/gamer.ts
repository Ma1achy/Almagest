// GAMER dust structure (Groeneboom & Dahle 2014, ApJ 783, 138, eq. 3).
// GPU twin: dust-field.wgsl (gamer_noise, gamer_sum, gamer_phi). Keep in step.
//
//   s(x)   = sum_k a_k P(R_k f_k x + o_k)                          (fractal sum, 16 octaves)
//   a_k    = f_k^-nu above the break (f_k < fBreak), continuing as f^-nuSmall below it
//   z      = s / sigma_total                                      (standardised)
//   Phi(x) = T(z) / E[T],   T(z) = (floor^2 + z^2)^(-alpha/2)    (Theta = 1/x, power alpha)
//
// The inversion turns the sum's zero crossings into a connected network of
// sharp filaments. Amount and placement (GAMER's A_arm * D(z, r)) come from
// the gas physics; this module supplies structure only, as a unit-mean
// multiplier.
//
// Footprint filtering. s is linear, so at a footprint it splits into the
// resolved octaves z_r (evaluated) and the unresolved remainder z_u, a sum
// of many independent octaves that is close to Gaussian with known
// variance sigma_u^2 (standardised units, sigma_u in [0, 1]). The filtered
// density is the conditional mean
//   Phi_f = E[T(z_r + z_u)] / E[T] = G(z_r, sigma_u) / M,
// a 1D Gaussian convolution of T, tabulated once. Its average over z_r is M
// at every footprint, so dust mass is conserved under zoom and nothing pops;
// filaments sharpen continuously as octaves resolve. z is standardised by
// the full-spectrum variance (a constant), never a running rms.

import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';
import { dustFrame, type DustFieldParams, type ShearFn } from './field';

// ---------------------------------------------------------------- octave table
// 16 octaves from the top period (0.35 kpc) reach ~0.01 pc at lacunarity 2,
// where nearby clouds still show turbulent structure (Herschel, Polaris
// Flare). Each octave has its own random rotation (Shoemake quaternion), a
// small lacunarity jitter, and a golden-ratio offset, so no two octaves
// share a lattice axis or origin. dust-field.wgsl GAMER_ROT / GAMER_LAC are
// generated from these (tools/gamer-wgsl-consts.ts).
export const GAMER_K = 16;
const gdraw = (k: number, axis: number) => randF32(0x5d057 + 500, STREAM_PHOTO_DUST, k, axis);
export const GAMER_ROTATIONS = Array.from({ length: GAMER_K }, (_, k) => {
  const u = gdraw(k, 0), a = 2 * Math.PI * gdraw(k, 1), b = 2 * Math.PI * gdraw(k, 2);
  const x = Math.sqrt(1 - u) * Math.sin(a), y = Math.sqrt(1 - u) * Math.cos(a);
  const z = Math.sqrt(u) * Math.sin(b), w = Math.sqrt(u) * Math.cos(b);
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
});
export const GAMER_LACUNARITY = Array.from({ length: GAMER_K }, (_, k) => 0.965 + 0.07 * gdraw(k, 3));
export const GAMER_OFFSETS = Array.from({ length: GAMER_K }, (_, k) => [0.6180339 * (k + 1) % 1, 0.7548777 * (k + 1) % 1, 0.5698403 * (k + 1) % 1]);

/** Single-octave rms of gamerNoise, measured over 4e5 uniform points (0.2700). */
export const GAMER_OCTAVE_RMS = 0.27;


/**
 * Structure parameters. Milky Way calibration v2 (2026-12-16), band cascade:
 * GAMER eq. 3 is one inverted sum over ~8 linear frequencies, i.e. about one
 * decade of scale. One inversion stretched over 16 octaves cannot hold the
 * Edenhofer statistics (36-1150 pc) and the Polaris Flare small-scale slope
 * together (1,700 GPU maps, tools/gamer-cal-gpu.ts: the zero-crossing sheets
 * turn into a foam that a 36 pc beam averages to Gaussian). So Phi is a product
 * of GAMER sums, one per band of GAMER_BAND octaves (350-44, 44-5.5,
 * 5.5-0.7, 0.7-0.09 pc), each standardised by its own sigma: filaments within filaments.
 * Band b inverts with alpha decay^b. decay 1 (MW chi 0.74, small-scale beta
 * 2.57, band rms 0.42) made nearby clouds read as black ropes; decay 0.7 keeps
 * MW chi 0.74 and gives beta 2.88, band rms 0.23, inside the factor-2 rms
 * tolerance of the continuity target (0.47). Chosen: nu 1, alpha 2, floor 0.1,
 * decay 0.7.
 */
export interface GamerParams {
  /** Amplitude spectral index above the break: a_k = f_k^-nu. */
  nu: number;
  /** Amplitude spectral index below the break (turbulent cascade). */
  nuSmall: number;
  /** Break frequency in units of the top frequency (top period / break period). */
  fBreak: number;
  /** Filament sharpness (power of the inverse transform). */
  alpha: number;
  /** Core floor of the inverse transform, in standardised units. */
  floor: number;
  /** Per-band filament power decay: band b inverts with alpha * decay^b. */
  decay: number;
}
export const GAMER_DEFAULTS: GamerParams = { nu: 1, nuSmall: 1, fBreak: 1e9, alpha: 2, floor: 0.1, decay: 0.7 };
/** Filament power of band b. */
export const gamerBandAlpha = (g: GamerParams, b: number) => g.alpha * g.decay ** b;
/** Octaves per GAMER band; GAMER_K / GAMER_BAND bands multiply. */
export const GAMER_BAND = 4;
export const GAMER_BANDS = 4;

// ---------------------------------------------------------------- noise

const G12 = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]] as const;

/** Integer lattice hash (u32 arithmetic, identical to gamer_hash in WGSL). */
export function gamerHash(x: number, y: number, z: number) {
  let a = (Math.imul(x >>> 0, 1664525) + 1013904223) >>> 0;
  let b = (Math.imul(y >>> 0, 1664525) + 1013904223) >>> 0;
  let c = (Math.imul(z >>> 0, 1664525) + 1013904223) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0; b = (b + Math.imul(c, a)) >>> 0; c = (c + Math.imul(a, b)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0; b = (b ^ (b >>> 16)) >>> 0; c = (c ^ (c >>> 16)) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0; b = (b + Math.imul(c, a)) >>> 0; c = (c + Math.imul(a, b)) >>> 0;
  return (a ^ b ^ c) >>> 0;
}

/** Gradient noise on the integer lattice, quintic fade, 12 edge gradients. Zero mean, rms GAMER_OCTAVE_RMS. */
export function gamerNoise(px: number, py: number, pz: number) {
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  const fx = px - ix, fy = py - iy, fz = pz - iz;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const ux = fade(fx), uy = fade(fy), uz = fade(fz);
  let n = 0;
  for (let c = 0; c < 8; c++) {
    const ox = c & 1, oy = (c >> 1) & 1, oz = (c >> 2) & 1;
    const w = (ox ? ux : 1 - ux) * (oy ? uy : 1 - uy) * (oz ? uz : 1 - uz);
    const g = G12[gamerHash(ix + ox, iy + oy, iz + oz) % 12]!;
    n += w * (g[0] * (fx - ox) + g[1] * (fy - oy) + g[2] * (fz - oz));
  }
  return n;
}

// ---------------------------------------------------------------- spectrum

/** Octave frequencies (relative to the top period) for a field's lacunarity. */
export function gamerFrequencies(ratio: number) {
  const f: number[] = [];
  let v = 1;
  for (let k = 0; k < GAMER_K; k++) { f.push(v); v *= ratio * GAMER_LACUNARITY[k]!; }
  return f;
}

/** Amplitudes (broken power law, continuous at the break) and the full-spectrum standard deviation of s. */
export function gamerSpectrum(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak'>, ratio: number) {
  const f = gamerFrequencies(ratio);
  const a = f.map(v => v <= g.fBreak ? v ** -g.nu : g.fBreak ** -g.nu * (v / g.fBreak) ** -g.nuSmall);
  const total = Math.sqrt(a.reduce((s, v) => s + v * v, 0)) * GAMER_OCTAVE_RMS;
  // Each band is standardised by its own sigma; band[k] is a_k / sigma_band(k).
  const band = a.map((v, k) => {
    const b = Math.floor(k / GAMER_BAND);
    return v / (Math.sqrt(a.slice(b * GAMER_BAND, (b + 1) * GAMER_BAND).reduce((s, x) => s + x * x, 0)) * GAMER_OCTAVE_RMS);
  });
  return { f, a, total, band };
}

/**
 * Resolution weight of an octave whose period spans `width` footprints^-1
 * (width = footprint * frequency / period). Fully resolved below 1/8,
 * gone at 1/4: the inversion sharpens zero crossings well below the
 * octave's period, so keep two octaves of margin before Nyquist.
 */
export function gamerResolve(width: number) {
  const t = Math.min(1, Math.max(0, (width - 0.25) / 0.25));
  return 1 - t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- field

export interface GamerSample { zr: number; su: number }

/**
 * Resolved standardised sum z_r and unresolved standard deviation sigma_u at
 * a world point for a footprint (scene units). A partially resolved octave
 * contributes w a P to z_r and (1 - w^2) a^2 rms^2 to the unresolved variance.
 */
export function gamerSum(p: DustFieldParams, g: GamerParams, world: readonly [number, number, number], footprint: number, shear?: ShearFn): GamerSample[] {
  const { q, stretch } = dustFrame(p, world, shear);
  const { f, band } = gamerSpectrum(g, p.ratio);
  const x = q[0] / p.topPeriod, y = q[1] / p.topPeriod, zq = q[2] / p.topPeriod;
  const fp = footprint / p.topPeriod;
  const out: GamerSample[] = [];
  for (let b = 0; b < GAMER_BANDS; b++) {
    let sum = 0, unresolved = 0;
    for (let k = b * GAMER_BAND; k < (b + 1) * GAMER_BAND; k++) {
      // One global anisotropy (p.vertical, inside dustFrame), as in GAMER.
      const w = gamerResolve(fp * Math.max(stretch, p.vertical) * f[k]!);
      const ak = band[k]!;
      unresolved += (1 - w * w) * ak * ak;
      if (w <= 0) continue;
      const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!;
      const px = x * f[k]!, py = y * f[k]!, pz = zq * f[k]!;
      sum += w * ak * gamerNoise(
        R[0]! * px + R[1]! * py + R[2]! * pz + 17 * o[0]! + 31 * p.phase[0]!,
        R[3]! * px + R[4]! * py + R[5]! * pz + 17 * o[1]! + 31 * p.phase[1]!,
        R[6]! * px + R[7]! * py + R[8]! * pz + 17 * o[2]! + 31 * p.phase[2]!);
    }
    out.push({ zr: sum, su: Math.min(1, Math.sqrt(unresolved) * GAMER_OCTAVE_RMS) });
  }
  return out;
}

// ---------------------------------------------------------------- transform and LUT

export const gamerT = (z: number, g: GamerParams) => (g.floor * g.floor + z * z) ** (-0.5 * g.alpha);

// Gauss-Legendre-free 1D convolution on a fine grid: T is peaked (width
// ~floor), so integrate on a uniform grid much finer than the floor.
const DZ = 0.01, ZSPAN = 6;

/** G(z_r, sigma_u) = E[T(z_r + e)], e ~ N(0, sigma_u^2). */
export function gamerG(zr: number, su: number, g: GamerParams) {
  if (su < 1e-4) return gamerT(zr, g);
  let s = 0, wsum = 0;
  const lo = zr - ZSPAN * su, hi = zr + ZSPAN * su;
  const step = Math.min(DZ, su / 6);
  for (let z = lo; z <= hi; z += step) {
    const e = (z - zr) / su, w = Math.exp(-0.5 * e * e);
    s += w * gamerT(z, g); wsum += w;
  }
  return s / wsum;
}

// ---------------------------------------------------------------- measured normalisation
// The resolved sum is not Gaussian when few octaves dominate (steep nu):
// lattice gradient noise is platykurtic. As GAMER does, normalise by the
// measured distribution: for each unresolved level sigma_u (LUT row), M is
// the mean of G(z_r, sigma_u) over real samples of z_r at a footprint with
// that sigma_u. G for every row comes from heat-equation steps (each row
// convolves the previous with the small Gaussian of the variance increment).

/** LUT: one slice per band, baked at that band's exact alpha (no alpha interpolation). */
export const LUT_N = 64, LUT_NA = GAMER_BANDS, LUT_ZMAX = 8;
const ZG = 10, NG = 4001, DG = 2 * ZG / (NG - 1);
// Rows include both ends: sigma_u = 0 (the bare transform) and 1 (nothing resolved: exactly 1).
const rowSigma = (j: number, n = LUT_N) => j / (n - 1);

/** G on the fine grid for every LUT row (sigma_u = (j + .5) / n), by incremental Gaussian smoothing. */
function gamerRows(g: GamerParams, n = LUT_N) {
  const rows: Float64Array[] = [];
  let cur = new Float64Array(NG);
  for (let i = 0; i < NG; i++) cur[i] = gamerT(-ZG + i * DG, g);
  let prev = 0;
  for (let j = 0; j < n; j++) {
    const sd = Math.sqrt(Math.max(0, rowSigma(j, n) ** 2 - prev * prev));
    if (sd === 0) { rows.push(cur.slice()); prev = rowSigma(j, n); continue; }
    const h = Math.max(1, Math.ceil(6 * sd / DG));
    const ker = new Float64Array(2 * h + 1);
    let ks = 0;
    for (let t = -h; t <= h; t++) ks += ker[t + h] = Math.exp(-0.5 * (t * DG / sd) ** 2);
    const next = new Float64Array(NG);
    for (let i = 0; i < NG; i++) {
      let acc = 0;
      for (let t = -h; t <= h; t++) {
        const q = i + t;
        // Beyond the grid T keeps its asymptote |z|^-alpha; clamp to the edge value.
        acc += ker[t + h]! * cur[q < 0 ? 0 : q >= NG ? NG - 1 : q]!;
      }
      next[i] = acc / ks;
    }
    rows.push(next); cur = next; prev = rowSigma(j, n);
  }
  return rows;
}
const gridAt = (row: Float64Array, z: number) => {
  const x = (Math.min(ZG, Math.max(-ZG, z)) + ZG) / DG, i = Math.min(NG - 2, Math.floor(x));
  return row[i]! + (x - i) * (row[i + 1]! - row[i]!);
};

/**
 * Real samples of z_r for every LUT row. Each octave's noise is drawn once
 * at `count` independent points; a row's z_r is the same samples weighted
 * by the resolve weights at the footprint whose sigma_u is that row's
 * (bisection on the spectrum alone, unsheared frame). 2e5 samples keep the
 * normaliser's Monte Carlo error near 0.4% for the heavy-tailed transform.
 */
function gamerResolvedSamples(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak'>, ratio: number, n = LUT_N, count = 200000) {
  // Bands share relative amplitudes (a_k = f_k^-nu, ratio 2): the first band's
  // samples serve every band.
  const sp = gamerSpectrum(g, ratio);
  const f = sp.f.slice(0, GAMER_BAND), a = sp.a.slice(0, GAMER_BAND);
  const total = Math.sqrt(a.reduce((s, v) => s + v * v, 0)) * GAMER_OCTAVE_RMS;
  const K = f.length;
  let seed = 0x9e3779b9;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const noise = new Float32Array(K * count);
  for (let i = 0; i < count; i++) for (let k = 0; k < K; k++) noise[i * K + k] = gamerNoise(997 * rnd(), 997 * rnd(), 997 * rnd());
  const weights = (fp: number) => f.map(fk => gamerResolve(fp * fk));
  const suOf = (w: number[]) => Math.min(1, Math.sqrt(w.reduce((s, wk, k) => s + (1 - wk * wk) * a[k]! * a[k]!, 0)) * GAMER_OCTAVE_RMS / total);
  const out: Float64Array[] = [];
  for (let j = 0; j < n; j++) {
    const want = rowSigma(j, n);
    let lo = -9, hi = 2;
    for (let it = 0; it < 50; it++) { const mid = 0.5 * (lo + hi); if (suOf(weights(10 ** mid)) < want) lo = mid; else hi = mid; }
    const c = weights(10 ** (0.5 * (lo + hi))).map((wk, k) => wk * a[k]! / total);
    const zs = new Float64Array(count);
    for (let i = 0; i < count; i++) { let z = 0; for (let k = 0; k < K; k++) z += c[k]! * noise[i * K + k]!; zs[i] = z; }
    out.push(zs);
  }
  return out;
}

/** Filter table for one parameter set: G rows on the fine grid and their measured means. */
export interface GamerTable { rows: Float64Array[]; mean: Float64Array }
const tables = new Map<string, GamerTable>();
const sampleCache = new Map<string, Float64Array[]>();
export function gamerTable(g: GamerParams, ratio = 2): GamerTable {
  const key = `${g.nu}|${g.nuSmall}|${g.fBreak}|${g.alpha}|${g.floor}|${ratio}`;
  const hit = tables.get(key);
  if (hit) return hit;
  const sk = `${g.nu}|${g.nuSmall}|${g.fBreak}|${ratio}`;
  let samples = sampleCache.get(sk);
  if (!samples) { samples = gamerResolvedSamples(g, ratio); sampleCache.set(sk, samples); }
  const rows = gamerRows(g);
  const mean = new Float64Array(rows.length);
  rows.forEach((row, j) => { let s = 0; for (const z of samples![j]!) s += gridAt(row, z); mean[j] = s / samples![j]!.length; });
  const t = { rows, mean };
  tables.set(key, t);
  return t;
}

/** ln(G / M) at (z_r, sigma_u), bilinear over LUT rows: the CPU twin of the LUT read. */
export function gamerLogPhi(s: GamerSample, g: GamerParams, ratio = 2) {
  const t = gamerTable(g, ratio), n = t.rows.length;
  const y = Math.min(n - 1, Math.max(0, s.su * (n - 1))), j = Math.min(n - 2, Math.floor(y)), f = y - j;
  const a = Math.log(gridAt(t.rows[j]!, s.zr) / t.mean[j]!), b = Math.log(gridAt(t.rows[j + 1]!, s.zr) / t.mean[j + 1]!);
  return a + f * (b - a);
}

/** Unit-mean filtered density at a sample. */
export const gamerPhi = (s: GamerSample | GamerSample[], g: GamerParams, ratio = 2) =>
  Math.exp((Array.isArray(s) ? s : [s]).reduce((t, x, b) => t + gamerLogPhi(x, { ...g, alpha: gamerBandAlpha(g, b) }, ratio), 0));

/** Gaussian-closure normaliser E[T(z)], z ~ N(0, 1) (reference only: the field uses the measured means). */
export const gamerMean = (g: GamerParams) => gamerG(0, 1, g);

// LUT layout (rgba16float 3D, LUT_N x LUT_N x LUT_NA, mip 0 only):
//   x: u = sqrt(|z_r| / LUT_ZMAX)  (dense near z = 0, where the filaments are)
//   y: sigma_u in [0, 1], row j at sigma_u = j / (LUT_N - 1), texel coordinate (sigma_u (LUT_N - 1) + .5) / LUT_N
//   z: band b at w = (b + 0.5) / LUT_NA, baked at alpha * decay^b
//   r: ln(G / M_measured) for the shared floor, nu and lacunarity; g, b, a unused.
// Texel centres at (i + 0.5) / n; the shader clamps to the centre range.
export function gamerLut(g: GamerParams, ratio = 2, n = LUT_N, na = LUT_NA) {
  const out = new Float32Array(4 * n * n * na);
  for (let k = 0; k < na; k++) {
    const gk: GamerParams = { ...g, alpha: gamerBandAlpha(g, k) };
    const t = gamerTable(gk, ratio);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, zr = LUT_ZMAX * u * u;
        out[4 * (i + n * (j + n * k))] = Math.log(gridAt(t.rows[j]!, zr) / t.mean[j]!);
      }
    }
  }
  return out;
}

/** Continuous LUT coordinates for a sample (same mapping as the shader, before clamping). */
export function gamerLutCoord(s: GamerSample, band: number) {
  return [Math.sqrt(Math.min(Math.abs(s.zr), LUT_ZMAX) / LUT_ZMAX), (s.su * (LUT_N - 1) + 0.5) / LUT_N, (band + 0.5) / LUT_NA] as const;
}
