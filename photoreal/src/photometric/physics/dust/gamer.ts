// GAMER dust structure (Groeneboom & Dahle 2014, ApJ 783, 138, eq. 3).
// GPU twin: dust-field.wgsl (gamer_noise, gamer_sum, gamer_ln_phi). Keep in step.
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
import { eddyFrame, eddyShear, type DustFieldParams, type ShearFn } from './field';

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
  /** Amplitude index, filament power and level of the first band (350 to 44 pc): see GAMER_DEFAULTS. */
  topNu: number; topAlpha: number; topLevel: number;
}
//
// The first band peaks where its sum crosses -topLevel, not 0 (2026-12-23).
// The surfaces z = 0 of a noise close round equal cells: seen face-on a thin
// disc became a net of clean membranes with holes of one size. The dust round
// the Sun (Edenhofer+2024, |r| < 420 pc) has ragged clumps in broken walls
// instead. An off-centre level opens the cells, and a flatter topNu roughens
// what is left. Against that map: rms of ln density per octave at 30, 60, 120
// and 240 pc 0.20 0.32 0.43 0.49; before 0.21 0.28 0.29 0.29, now 0.26 0.29
// 0.28 0.29. Densest tenth of the volume holds 0.66 of the dust; before 0.49,
// now 0.57. The large scales stay low: the Local Bubble adds to the map's.
export const GAMER_DEFAULTS: GamerParams = { nu: 1, nuSmall: 1, fBreak: 1e9, alpha: 2, floor: 0.1, decay: 0.7, topNu: .5, topAlpha: 2.5, topLevel: .7 };
/** Filament power of band b. */
export const gamerBandAlpha = (g: GamerParams, b: number) => b ? g.alpha * g.decay ** b : g.topAlpha;
/** Added to the band's sum before the inverse transform. */
export const gamerLevel = (g: GamerParams, b: number) => b ? 0 : g.topLevel;
/** Octaves per GAMER band; GAMER_K / GAMER_BAND bands multiply. */
export const GAMER_BAND = 4;
export const GAMER_BANDS = 4;

// ---------------------------------------------------------------- noise

/** Vectorised 2-round triple32 lattice hash (u32 arithmetic, identical to gamer_noise in WGSL). */
export function gamerHash(x: number, y: number, z: number) {
  let h = (Math.imul(x >>> 0, 0x8da6b343) + Math.imul(y >>> 0, 0xd8163841) + Math.imul(z >>> 0, 0xcb1ab31f)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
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
    const h = gamerHash(ix + ox, iy + oy, iz + oz);
    const r = Math.imul(h >>> 2, 0x55555556) >>> 0;
    const dx = fx - ox, dy = fy - oy, dz = fz - oz;
    const a = r >= 0x80000000 ? dy : dx;
    const b = r < 0x40000000 ? dy : dz;
    n += w * (((h & 1) ? -a : a) + ((h & 2) ? -b : b));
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
export function gamerSpectrum(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak' | 'topNu'>, ratio: number) {
  const f = gamerFrequencies(ratio);
  const a = f.map((v, k) => k < GAMER_BAND ? v ** -g.topNu : v <= g.fBreak ? v ** -g.nu : g.fBreak ** -g.nu * (v / g.fBreak) ** -g.nuSmall);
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

/**
 * Share of an octave the turbulence drives at radius r: the largest eddies
 * follow the layer's height, close to a straight line in radius: from `core`
 * times the top period at the centre to all of it at `full`. Wider octaves drop out
 * and the rest take their variance: the same turbulence, driven at a smaller size.
 */
export function gamerDrive(band: number, r: number, [full, core]: readonly [number, number], frequency: number) {
  if (band > 0 || r >= full) return 1;
  const t = Math.min(1, Math.max(0, 1 / (Math.max(core + (1 - core) * r / full, .125) * frequency) - 1));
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
  const { f, band } = gamerSpectrum(g, p.ratio);
  const twist = eddyShear(p, world, shear);
  const fp = footprint / p.topPeriod;
  const out: GamerSample[] = [];
  for (let b = 0; b < GAMER_BANDS; b++) {
    let sum = 0, unresolved = 0, driven = 0;
    for (let k = b * GAMER_BAND; k < (b + 1) * GAMER_BAND; k++) {
      // One global anisotropy (p.vertical, inside dustFrame), as in GAMER.
      const { q, stretch } = eddyFrame(p, world, twist, f[k]!);
      const w = gamerResolve(fp * Math.max(stretch, p.vertical) * f[k]!) / Math.sqrt(1 + (p.depth ?? 0) / p.topPeriod * f[k]!);
      const ak = band[k]! * gamerDrive(b, Math.hypot(world[0], world[1]), p.drive ?? [0, 0], f[k]!);
      driven += ak * ak;
      unresolved += (1 - w * w) * ak * ak;
      if (w <= 0) continue;
      const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!;
      const fk = f[k]! / p.topPeriod, px = q[0] * fk, py = q[1] * fk, pz = q[2] * fk;
      sum += w * ak * gamerNoise(
        R[0]! * px + R[1]! * py + R[2]! * pz + 17 * o[0]! + 31 * p.phase[0]!,
        R[3]! * px + R[4]! * py + R[5]! * pz + 17 * o[1]! + 31 * p.phase[1]!,
        R[6]! * px + R[7]! * py + R[8]! * pz + 17 * o[2]! + 31 * p.phase[2]!);
    }
    const norm = 1 / (GAMER_OCTAVE_RMS * Math.sqrt(driven));
    out.push({ zr: sum * norm, su: Math.min(1, Math.sqrt(unresolved / driven)) });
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

// ---------------------------------------------------------------- normalisation
// The resolved sum is not Gaussian when few octaves dominate (steep nu):
// lattice gradient noise is platykurtic. As GAMER does, normalise by the
// real distribution: for each unresolved level sigma_u (LUT row) and band, M
// is the mean of G(z_r, sigma_u) over the distribution of z_r at the
// footprint with that sigma_u. That distribution is exact up to one
// octave's noise histogram: octaves are independent (own rotation, offset
// and lattice scale), so the density of z_r = sum_k c_k P_k is the
// convolution of the scaled single-octave densities (FFT on the fine grid).
// The earlier estimate (2e5 joint samples, band 0's octaves for every band)
// left a ~0.4% Monte Carlo error per row, correlated over rows.
// G for every row comes from heat-equation steps (each row convolves the
// previous with the small Gaussian of the variance increment).
// The resolved sum is not Gaussian when few octaves dominate (steep nu):
// lattice gradient noise is platykurtic. As GAMER does, normalise by the
// measured distribution: for each unresolved level sigma_u (LUT row), M is
// the mean of G(z_r, sigma_u) over real samples of z_r at a footprint with
// that sigma_u. G for every row comes from heat-equation steps (each row
// convolves the previous with the small Gaussian of the variance increment).

/** LUT: one slice per band, baked at that band's exact alpha (no alpha interpolation). */
export const LUT_N = 64, LUT_NA = GAMER_BANDS, LUT_ZMAX = 8;
const ZG = 10, NG = 4001, DG = 2 * ZG / (NG - 1);
/** The fine z grid (z_i = -ZG + i DG, i < NG) of gamerSumDensity and the G rows. */
export const GAMER_FINE_GRID = { ZG, NG, DG } as const;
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

// One octave's noise density, symmetrised (gradient noise is odd), as a CDF on bins of OCT_DN.
const OCT_DN = 0.002, OCT_MAX = 1.6, OCT_BINS = Math.round(2 * OCT_MAX / OCT_DN);
let octaveCdf: Float64Array | null = null;
export function gamerOctaveCdf() {
  if (octaveCdf) return octaveCdf;
  const h = new Float64Array(OCT_BINS);
  let seed = 0x2545f491;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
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

// In-place radix-2 complex FFT (n a power of two).
function fft1(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b]! * cr - im[b]! * ci, xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi; re[a] = re[a]! + xr; im[a] = im[a]! + xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] = re[i]! / n; im[i] = im[i]! / n; }
}
const FFT_N = 8192;
/** Density of z = sum_k c_k P_k on the fine grid (NG points, spacing DG, unit integral). */
export function gamerSumDensity(c: number[]) {
  const cdf = gamerOctaveCdf();
  const pr = new Float64Array(FFT_N), pi = new Float64Array(FFT_N);
  pr[0] = 1;
  fft1(pr, pi, false);
  const half = (NG - 1) / 2;
  for (const ck of c) {
    if (!(ck > 0)) continue;
    // Mass of c_k P in each grid cell (exact for any c_k), centred at index 0 (circular).
    const kr = new Float64Array(FFT_N), ki = new Float64Array(FFT_N);
    const reach = Math.min(half, Math.ceil(ck * OCT_MAX / DG) + 1);
    for (let i = -reach; i <= reach; i++) {
      const m = octaveCdfAt(cdf, (i + 0.5) * DG / ck) - octaveCdfAt(cdf, (i - 0.5) * DG / ck);
      kr[(i + FFT_N) % FFT_N] = m;
    }
    fft1(kr, ki, false);
    for (let i = 0; i < FFT_N; i++) { const r = pr[i]! * kr[i]! - pi[i]! * ki[i]!; pi[i] = pr[i]! * ki[i]! + pi[i]! * kr[i]!; pr[i] = r; }
  }
  fft1(pr, pi, true);
  const out = new Float64Array(NG);
  let s = 0;
  for (let i = 0; i < NG; i++) { out[i] = Math.max(0, pr[(i - half + FFT_N) % FFT_N]!); s += out[i]!; }
  for (let i = 0; i < NG; i++) out[i] = out[i]! / (s * DG);
  return out;
}

/**
 * The density of z_r for every LUT row of band `band`: the weights at the
 * footprint whose sigma_u is that row's (bisection on the band's own
 * spectrum and lacunarities, unsheared frame: a stretch only rescales the footprint).
 */
function gamerResolvedDensity(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak' | 'topNu'>, ratio: number, band: number, n = LUT_N) {
  const sp = gamerSpectrum(g, ratio);
  const f = sp.f.slice(band * GAMER_BAND, (band + 1) * GAMER_BAND), a = sp.a.slice(band * GAMER_BAND, (band + 1) * GAMER_BAND);
  const total = Math.sqrt(a.reduce((s, v) => s + v * v, 0)) * GAMER_OCTAVE_RMS;
  const weights = (fp: number) => f.map(fk => gamerResolve(fp * fk));
  const suOf = (w: number[]) => Math.min(1, Math.sqrt(w.reduce((s, wk, k) => s + (1 - wk * wk) * a[k]! * a[k]!, 0)) * GAMER_OCTAVE_RMS / total);
  const out: Float64Array[] = [];
  for (let j = 0; j < n; j++) {
    const want = rowSigma(j, n);
    let lo = -9, hi = 4;
    for (let it = 0; it < 60; it++) { const mid = 0.5 * (lo + hi); if (suOf(weights(10 ** mid)) < want) lo = mid; else hi = mid; }
    out.push(gamerSumDensity(weights(10 ** (0.5 * (lo + hi))).map((wk, k) => wk * a[k]! / total)));
  }
  return out;
}

/** Filter table for one parameter set and band: G rows on the fine grid, the density of z_r per row and the means M. */
export interface GamerTable { rows: Float64Array[]; mean: Float64Array; density: Float64Array[] }
const tables = new Map<string, GamerTable>();
const densityCache = new Map<string, Float64Array[]>();
export function gamerTable(g: GamerParams, ratio = 2, band = 0): GamerTable {
  const level = gamerLevel(g, band);
  const key = `${g.nu}|${g.nuSmall}|${g.fBreak}|${g.topNu}|${level}|${g.alpha}|${g.floor}|${ratio}|${band}`;
  const hit = tables.get(key);
  if (hit) return hit;
  const dk = `${g.nu}|${g.nuSmall}|${g.fBreak}|${g.topNu}|${ratio}|${band}`;
  let density = densityCache.get(dk);
  if (!density) { density = gamerResolvedDensity(g, ratio, band, LUT_N); densityCache.set(dk, density); }
  const rows = gamerRows(g);
  const mean = new Float64Array(rows.length);
  rows.forEach((row, j) => { let s = 0; const p = density![j]!; for (let i = 0; i < NG; i++) s += p[i]! * gridAt(row, -ZG + i * DG + level); mean[j] = s * DG; });
  const t = { rows, mean, density };
  tables.set(key, t);
  return t;
}

/** ln(G / M) at (z_r, sigma_u), bilinear over LUT rows: the CPU twin of the LUT read. */
export function gamerLogPhi(s: GamerSample, g: GamerParams, ratio = 2, band = 0) {
  const t = gamerTable(g, ratio, band), n = t.rows.length, zr = s.zr + gamerLevel(g, band);
  const y = Math.min(n - 1, Math.max(0, s.su * (n - 1))), j = Math.min(n - 2, Math.floor(y)), f = y - j;
  const a = Math.log(gridAt(t.rows[j]!, zr) / t.mean[j]!), b = Math.log(gridAt(t.rows[j + 1]!, zr) / t.mean[j + 1]!);
  return a + f * (b - a);
}

/** Unit-mean filtered density at a sample. */
export const gamerPhi = (s: GamerSample | GamerSample[], g: GamerParams, ratio = 2) =>
  Math.exp((Array.isArray(s) ? s : [s]).reduce((t, x, b) => t + gamerLogPhi(x, { ...g, alpha: gamerBandAlpha(g, b) }, ratio, b), 0));

/** Gaussian-closure normaliser E[T(z)], z ~ N(0, 1) (reference only: the field uses the measured means). */
export const gamerMean = (g: GamerParams) => gamerG(0, 1, g);

// LUT layout (rgba16float 3D, LUT_N x LUT_N x LUT_NA, mip 0 only):
//   x: u = sqrt(|z_r + level| / LUT_ZMAX)  (dense near 0, where the filaments are)
//   y: sigma_u in [0, 1], row j at sigma_u = j / (LUT_N - 1), texel coordinate (sigma_u (LUT_N - 1) + .5) / LUT_N
//   z: band b at w = (b + 0.5) / LUT_NA, baked at alpha * decay^b
//   r: ln(G / M) for the shared floor, nu and lacunarity; g, b, a unused.
// Texel centres at (i + 0.5) / n; the shader clamps to the centre range.
// Each row is then normalised as the shader reads it: f16 values, linear in
// u between 64 texels. The read's mean over the row's z_r density is made
// exactly 1 (a constant per row commutes with the interpolation along u),
// so E[Phi] = 1 holds for the texture, not only for the fine grid.

/** Nearest f16 value (round half away from zero; ties do not occur for these values in practice). */
export function f16Round(x: number) {
  if (x === 0 || !Number.isFinite(x)) return x;
  const e = Math.max(Math.floor(Math.log2(Math.abs(x))), -14);
  const q = 2 ** (e - 10);
  return Math.round(x / q) * q;
}
/** The shader's read of one LUT row (dust-field.wgsl gamer_ln_phi, on a row): linear in u over the n texels. */
export function gamerLutRowRead(row: ArrayLike<number>, zr: number, n = LUT_N) {
  const u = Math.sqrt(Math.min(Math.abs(zr), LUT_ZMAX) / LUT_ZMAX);
  const x = Math.min(n - 1, Math.max(0, u * n - 0.5)), i = Math.min(n - 2, Math.floor(x));
  return row[i]! + (x - i) * (row[i + 1]! - row[i]!);
}
/** Mean of exp(read) over a density on the fine grid. */
function rowReadMean(row: ArrayLike<number>, p: Float64Array, n: number, level: number) {
  let s = 0;
  for (let i = 0; i < NG; i++) if (p[i]! > 0) s += p[i]! * Math.exp(gamerLutRowRead(row, -ZG + i * DG + level, n));
  return s * DG;
}
export function gamerLut(g: GamerParams, ratio = 2, n = LUT_N, na = LUT_NA) {
  const out = new Float32Array(4 * n * n * na);
  for (let k = 0; k < na; k++) {
    const gk: GamerParams = { ...g, alpha: gamerBandAlpha(g, k) };
    const t = gamerTable(gk, ratio, k);
    for (let j = 0; j < n; j++) {
      const row = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, zr = LUT_ZMAX * u * u;
        row[i] = f16Round(Math.log(gridAt(t.rows[j]!, zr) / t.mean[j]!));
      }
      // The last row (nothing resolved) is exactly 0 already.
      for (let it = 0; it < 3 && j < n - 1; it++) {
        const c = Math.log(rowReadMean(row, t.density[j]!, n, gamerLevel(g, k)));
        for (let i = 0; i < n; i++) row[i] = f16Round(row[i]! - c);
      }
      for (let i = 0; i < n; i++) out[4 * (i + n * (j + n * k))] = row[i]!;
    }
  }
  return out;
}

/** Continuous LUT coordinates for a sample (same mapping as the shader, before clamping). */
export function gamerLutCoord(s: GamerSample, band: number) {
  return [Math.sqrt(Math.min(Math.abs(s.zr), LUT_ZMAX) / LUT_ZMAX), (s.su * (LUT_N - 1) + 0.5) / LUT_N, (band + 0.5) / LUT_NA] as const;
}
