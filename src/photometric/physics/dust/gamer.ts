// GAMER dust structure (Groeneboom & Dahle 2014, ApJ 783, 138, eq. 3).
// GPU twin: dust-field.wgsl (gamer_noise, gamer_sum, gamer_ln_phi). Keep in step.
//
//   s(x)   = sum_k a_k P(R_k f_k x + o_k)                          (fractal sum, 16 octaves)
//   a_k    = f_k^-nu above the break (f_k < fBreak), continuing as f^-nuSmall below it
//   z1, z2 = two such sums over halves of a band's octaves, each standardised
//   Phi(x) = T(r) / E[T],   T(r) = (floor^2 + r^2)^(-alpha/2),  r^2 = z1^2 + z2^2
//
// One sum, as in the paper, peaks on the surfaces z = 0. They close round
// cells of one size, and a line of sight sees a net with round holes. Two sums
// are both 0 on lines, so the inversion makes filaments (2026-12-23). Amount and placement (GAMER's A_arm * D(z, r)) come from
// the gas physics; this module supplies structure only, as a unit-mean
// multiplier.
//
// Footprint filtering. s is linear, so at a footprint it splits into the
// resolved octaves z_r (evaluated) and the unresolved remainder z_u, a sum
// of many independent octaves that is close to Gaussian with known
// variance sigma_u^2 (standardised units, sigma_u in [0, 1]; the mean of the
// two sums'). The filtered density is the conditional mean
//   Phi_f = E[T(|z_r + z_u|)] / E[T] = G(|z_r|, sigma_u) / M,
// a 2D Gaussian convolution of T, tabulated once. Its average over z_r is M
// at every footprint, so dust mass is conserved under zoom and nothing pops;
// filaments sharpen continuously as octaves resolve. z is standardised by
// the full-spectrum variance (a constant), never a running rms.

import { randF32 } from '../../../core/rng';
import { STREAM_PHOTO_DUST } from '../../../core/streams';
import { dustFrame, eddyFrame, eddyShear, type DustFieldParams, type ShearFn } from './field';
import baked from '../data/gamer-mean.json';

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
  /** Amplitude index, filament power and core floor of the first band (350 to 44 pc). */
  topNu: number; topAlpha: number; topFloor: number;
  /** Absent: one sum a band, peaks on surfaces. Else the noise of cloud/galaxy-real: so many bands from the coarsest on surfaces, the others on lines (two sums). */
  sheets?: number;
}
// Against Planck's dust column of Ophiuchus (GNILC, 140 pc), rms of ln column
// at 1-2, 2-4 and 4-8 pc 0.09 0.11 0.14: one sum a band gives 0.06 0.09 0.12
// through a 25 pc deep cloud.
export const GAMER_DEFAULTS: GamerParams = { nu: 1, nuSmall: 1, fBreak: 1e9, alpha: 2, floor: 0.1, decay: 0.7, topNu: 1, topAlpha: 2, topFloor: .1 };
/**
 * The noise of cloud/galaxy-real, for galaxies whose dust is judged from outside: its coarsest band, 350 to 44 pc, peaks on surfaces, which seen from the
 * side join into the long broken lanes of real discs; the finer ones peak on lines, run along the coarser and fray them. Each octave has the
 * shear of its own turnover. Table: gamer-lut-lanes.r16f, as that branch baked it.
 */
export const GAMER_LANES: GamerParams = { nu: 1, nuSmall: 1, fBreak: 1e9, alpha: 8 / 3, floor: 0.1, decay: 0.75, topNu: .5, topAlpha: 2.5, topFloor: .15, sheets: 1 };
/**
 * Spread, variance over the mean squared, that each octave of GAMER_LANES gives to a column through a layer LANE_LAYER_PC high (rms): what a gamma law of columns
 * needs so that the mean light through dust blurred to 12, 24, 48 and 96 pc is that through all of it. Measured on the barred spiral and the spiral at 3 to 9 kpc,
 * face on, for layers .3, 1 and 3 deep with their stars mixed in; other heights go as height^-LANE_THICK (60 and 150 pc were measured as well).
 */
export const LANE_SPREAD: readonly (readonly number[])[] = [[.08, .11, .18, .11], [.01, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], LANE_LAYER_PC = 82, LANE_THICK = .8;
/** Twin of dust_mean (dust-field.wgsl): share of its depth `tau` that a layer keeps for the light where `lost` of its spread is not drawn. */
export function dustMean(lost: number, tau: number, heightPc: number): number {
  const x = lost * tau * (LANE_LAYER_PC / Math.max(heightPc, 10)) ** LANE_THICK;
  return x < 1e-6 ? 1 : Math.log1p(x) / x;
}
/** Filament power of band b. */
export const gamerBandAlpha = (g: GamerParams, b: number) => b ? g.alpha * g.decay ** b : g.topAlpha;
/** Core floor of band b. */
export const gamerBandFloor = (g: GamerParams, b: number) => b ? g.floor : g.topFloor;
/** One band's own transform. */
export const gamerBandOf = (g: GamerParams, b: number): GamerParams => ({ ...g, alpha: gamerBandAlpha(g, b), floor: gamerBandFloor(g, b) });
/** The octaves of a band that make each of its sums: one sum of all four. */
export const GAMER_PAIR: readonly (readonly number[])[] = [[0, 1, 2, 3]];
/** The two sums of a band that peaks on lines. Both hold one of the two finest, so `gamerDrive` never empties one. */
const LINES: readonly (readonly number[])[] = [[0, 3], [1, 2]];
/** The octaves of band b that make each of its sums. */
export const gamerSums = (g: Pick<GamerParams, 'sheets'>, b: number) => g.sheets === undefined || b < g.sheets ? GAMER_PAIR : LINES;
/** Octaves per GAMER band; GAMER_K / GAMER_BAND bands multiply. */
export const GAMER_BAND = 4;
export const GAMER_BANDS = 4;

// ---------------------------------------------------------------- noise

/** Where the hash of a cell starts: linear in the cell, so offsets add (mod 2^32, any integer double). */
export const gamerCellHash = (x: number, y: number, z: number) =>
  (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(z, 0xcb1ab31f)) >>> 0;

/** Vectorised 2-round triple32 lattice hash (u32 arithmetic, identical to gamer_noise in WGSL). */
export function gamerHash(x: number, y: number, z: number) {
  let h = gamerCellHash(x, y, z);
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
export function gamerSpectrum(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak' | 'topNu' | 'sheets'>, ratio: number) {
  const f = gamerFrequencies(ratio);
  const a = f.map((v, k) => k < GAMER_BAND ? v ** -g.topNu : v <= g.fBreak ? v ** -g.nu : g.fBreak ** -g.nu * (v / g.fBreak) ** -g.nuSmall);
  const total = Math.sqrt(a.reduce((s, v) => s + v * v, 0)) * GAMER_OCTAVE_RMS;
  // Each sum is standardised by its own sigma; band[k] is a_k / sigma of octave k's sum.
  const band = a.map((v, k) => {
    const b = k - k % GAMER_BAND, own = gamerSums(g, b / GAMER_BAND).find(sum => sum.includes(k - b))!;
    return v / (Math.hypot(...own.map(j => a[b + j]!)) * GAMER_OCTAVE_RMS);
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
  const t = Math.min(1, Math.max(0, 1 / (Math.max(core + (1 - core) * r / full, .25) * frequency) - 1));
  return 1 - t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- field

/** Amplitude an octave keeps in a read that stands for a path, as a power of 1 + path / period (dust-field.wgsl GAMER_PATH). */
export const GAMER_PATH = -.1;
/** Gas a cloud has drawn in (gas/gather.ts): `at`, where it is now; inner, the width that parts eddies that came with it
 * from those made since; stretch, lengths there over lengths here. Footprints are then sizes at `at`. GamerHere in dust-field.wgsl. */
export interface Drawn { at: readonly [number, number, number]; inner: number; stretch: number }
/** Two places' noise as one of the same variance: `came`, the first one's share; apart, their squared distance in periods. */
export const gamerBoth = (x: number, y: number, came: number, apart: number) =>
  (Math.sqrt(came) * x + Math.sqrt(1 - came) * y) / Math.sqrt(1 + 2 * Math.exp(-6.6 * apart) * Math.sqrt(came * (1 - came)));
/** zr: size of the resolved sum; su: rms of the unresolved rest. Both over the band's own rms. */
export interface GamerSample { zr: number; su: number }

/**
 * Resolved standardised sum z_r and unresolved standard deviation sigma_u at
 * a world point for a footprint (scene units). A partially resolved octave
 * contributes w a P to z_r and (1 - w^2) a^2 rms^2 to the unresolved variance.
 */
export function gamerSum(p: DustFieldParams, g: GamerParams, world: readonly [number, number, number], footprint: number, shear?: ShearFn, drawn?: Drawn, warp = footprint): GamerSample[] {
  if (g.sheets !== undefined) return laneSum(p, g, world, footprint, shear, warp);
  const { f, band } = keptFor(g, p.ratio).spectrum, { q, stretch } = dustFrame(p, world, shear);
  const here = drawn && drawn.inner > 0 ? drawn : undefined, now = here ? dustFrame(p, here.at, shear).q : q, radius = Math.hypot(world[0], world[1]);
  return Array.from({ length: GAMER_BANDS }, (_, b) => {
    let sum = 0, unresolved = 0, driven = 0;
    for (let k = b * GAMER_BAND; k < (b + 1) * GAMER_BAND; k++) {
      const scale = f[k]! / p.topPeriod, came = here ? gamerResolve(here.inner * stretch * scale) : 1;
      const w = gamerResolve(footprint * stretch * scale * (here ? 1 + came * (here.stretch - 1) : 1)) * (1 + (p.depth ?? 0) * scale) ** GAMER_PATH;
      const ak = band[k]! * gamerDrive(b, radius, p.drive ?? [0, 0], f[k]!);
      driven += ak * ak;
      unresolved += (1 - w * w) * ak * ak;
      if (w <= 0) continue;
      const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!;
      const along = (q: readonly [number, number, number], i: number) => (R[3 * i]! * q[0] + R[3 * i + 1]! * q[1] + R[3 * i + 2]! * q[2]) * scale + 17 * o[i]! + 31 * p.phase[i]!;
      const noise = (q: readonly [number, number, number]) => gamerNoise(along(q, 0), along(q, 1), along(q, 2));
      sum += w * ak * (came >= 1 ? noise(q) : came <= 0 ? noise(now) : gamerBoth(noise(q), noise(now), came, q.reduce((s, v, i) => s + ((v - now[i]!) * scale) ** 2, 0)));
    }
    return { zr: Math.abs(sum) / Math.sqrt(driven) / GAMER_OCTAVE_RMS, su: Math.min(1, Math.sqrt(unresolved / driven)) };
  });
}

/** Shift of the finer bands along the coarser strands, periods, and what it squeezes (dust-field.wgsl GAMER_WARP, GAMER_SQUEEZE). */
const GAMER_WARP = .03, GAMER_SQUEEZE = 1.2;
/** The same for the noise of cloud/galaxy-real. What a cloud has drawn in is not told apart there. Twin: dust_lanes in dust-field.wgsl.
 * `warp`: the footprint whose sums place the finer bands (dust_lanes shares the finer read's). */
function laneSum(p: DustFieldParams, g: GamerParams, world: readonly [number, number, number], footprint: number, shear?: ShearFn, warp = footprint): GamerSample[] {
  const { f, band } = keptFor(g, p.ratio).spectrum, twist = eddyShear(p, world, shear), radius = Math.hypot(world[0], world[1]), out: GamerSample[] = [];
  // The coarser strands' shift, added in each octave's own frame.
  let x = 0, y = 0, z = 0;
  for (let b = 0; b < GAMER_BANDS; b++) {
    let square = 0, share = 0;
    const shift: number[] = [], sums = gamerSums(g, b);
    for (const sum of sums) {
      let resolved = 0, unresolved = 0, driven = 0, moved = 0;
      for (const j of sum) {
        const k = b * GAMER_BAND + j, { q, stretch } = eddyFrame(p, world, twist, f[k]!);
        const span = Math.max(stretch, p.vertical) * (b ? GAMER_SQUEEZE : 1) / p.topPeriod * f[k]!, path = (1 + (p.depth ?? 0) / p.topPeriod * f[k]!) ** GAMER_PATH;
        const w = gamerResolve(footprint * span) * path, m = warp === footprint ? w : gamerResolve(warp * span) * path;
        const ak = band[k]! * gamerDrive(b, radius, p.drive ?? [0, 0], f[k]!);
        driven += ak * ak;
        unresolved += (1 - w * w) * ak * ak;
        if (w <= 0 && m <= 0) continue;
        const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!, a = (q[0] / p.topPeriod + x) * f[k]!, c = (q[1] / p.topPeriod + y) * f[k]!, d = (q[2] / p.topPeriod + z) * f[k]!;
        const at = (i: number) => R[3 * i]! * a + R[3 * i + 1]! * c + R[3 * i + 2]! * d + 17 * o[i]! + 31 * p.phase[i]!;
        const n = ak * gamerNoise(at(0), at(1), at(2));
        resolved += w * n; moved += m * n;
      }
      square += resolved * resolved / driven;
      share += unresolved / driven / sums.length;
      shift.push(moved / Math.sqrt(driven) / GAMER_OCTAVE_RMS * GAMER_WARP / f[b * GAMER_BAND]!);
    }
    x += .36 * shift[0]! + .8 * (shift[1] ?? 0); y += .48 * shift[0]! - .6 * (shift[1] ?? 0); z += .8 * shift[0]!;
    out.push({ zr: Math.sqrt(square) / GAMER_OCTAVE_RMS, su: Math.min(1, Math.sqrt(share)) });
  }
  return out;
}

// ---------------------------------------------------------------- transform and LUT

export const gamerT = (r: number, g: GamerParams) => (g.floor * g.floor + r * r) ** (-0.5 * g.alpha);

/**
 * G(r, sigma_u) = E[T(|(r, 0) + e|)], e one independent N(0, sigma_u^2) for each of the band's `sums`. T is a
 * sum of Gaussians, T = int s^(alpha/2 - 1) exp(-s (floor^2 + r^2)) ds / Gamma(alpha/2),
 * and each blurs in closed form, which leaves one smooth integral over ln s.
 */
export function gamerG(r: number, su: number, g: GamerParams, sums: number = GAMER_PAIR.length) {
  if (su < 1e-4) return gamerT(r, g);
  const a = g.alpha / 2, dt = .2; let sum = 0, unit = 0;
  for (let t = -20; t < Math.log(40) - 2 * Math.log(g.floor); t += dt) {
    const s = Math.exp(t), w = Math.exp(a * t - s * g.floor * g.floor), wide = 1 / (1 + 2 * s * su * su);
    unit += w; sum += w * wide ** (sums / 2) * Math.exp(-s * r * r * wide);
  }
  // unit is Gamma(alpha/2) floor^-alpha, on the same nodes.
  return sum / unit * g.floor ** -g.alpha;
}

// ---------------------------------------------------------------- normalisation
// The resolved sums are not Gaussian when few octaves dominate (steep nu):
// lattice gradient noise is platykurtic. As GAMER does, normalise by the
// real distribution: for each unresolved level sigma_u (LUT row) and band, M
// is the mean of G over the distribution of |z_r| at the footprint with that
// sigma_u. It is exact up to one octave's noise histogram: octaves are
// independent (own rotation, offset and lattice scale), so the density of each
// sum is the convolution of its scaled single-octave densities (FFT on the
// fine grid), and that of the length follows from the two.

/** LUT: one slice per band, baked at that band's exact alpha (no alpha interpolation). */
export const LUT_N = 64, LUT_NA = GAMER_BANDS, LUT_ZMAX = 8;
/** Slices of the texture, a power of two so that their middles are exact: the bands' own, then from LUT_LANES the four of GAMER_LANES as lines, then its first on surfaces. */
export const LUT_SLICES = 16, LUT_LANES = GAMER_BANDS;
const ZG = 10, NG = 4001, DG = 2 * ZG / (NG - 1);
/** The fine z grid (z_i = -ZG + i DG, i < NG) of gamerSumDensity. */
export const GAMER_FINE_GRID = { ZG, NG, DG } as const;
/** The grid of |z_r|: r_i = i^2 RG, i < NR, finest on the lines. */
export const NR = 601, RG = ZG / (NR - 1) ** 2;
// Rows include both ends: sigma_u = 0 (the bare transform) and 1 (nothing resolved: exactly 1).
const rowSigma = (j: number, n = LUT_N) => j / (n - 1);

/** ln G on the |z_r| grid for one LUT row: gamerG, with what does not depend on r worked out once. */
export function gamerRow(g: GamerParams, su: number, sums: number = GAMER_PAIR.length) {
  if (su < 1e-4) return Float64Array.from({ length: NR }, (_, i) => Math.log(gamerT(i * i * RG, g)));
  const amount: number[] = [], sharp: number[] = [], a = g.alpha / 2, dt = .2; let unit = 0;
  for (let t = -20; t < Math.log(40) - 2 * Math.log(g.floor); t += dt) {
    const s = Math.exp(t), w = Math.exp(a * t - s * g.floor * g.floor), wide = 1 / (1 + 2 * s * su * su);
    unit += w; amount.push(w * wide ** (sums / 2)); sharp.push(s * wide);
  }
  const top = g.floor ** -g.alpha, m = amount.length;
  return Float64Array.from({ length: NR }, (_, i) => {
    const r = i * i * RG, r2 = r * r; let sum = 0;
    // `sharp` only rises: past here the rest is nothing.
    for (let k = 0; k < m; k++) { const x = sharp[k]! * r2; if (x > 745) break; sum += amount[k]! * Math.exp(-x); }
    return Math.log(sum / unit * top);
  });
}
const gridAt = (row: Float64Array, r: number) => {
  const x = Math.min(NR - 1, Math.sqrt(Math.abs(r) / RG)), i = Math.min(NR - 2, Math.floor(x));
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

/** Mass of |(z1, z2)| in each cell of the |z_r| grid, from the two sums' octave weights. */
export function gamerLengthMass(sums: number[][]) {
  const [p, second] = sums.map(gamerSumDensity) as [Float64Array, Float64Array], out = new Float64Array(NR), half = (NG - 1) / 2;
  if (!second) {
    for (let i = 0; i <= half; i++) for (const [z, m] of i ? [[(i - .25) * DG, 1], [(i + .25) * DG, 1]] as const : [[.125 * DG, .5], [.375 * DG, .5]] as const)
      out[Math.min(NR - 1, Math.round(Math.sqrt(z / RG)))]! += m * p[half + i]! * DG;
    return out;
  }
  const q = second;
  // Both are even: fold to |z|. `below` is the mass of the second sum under a bound.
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
    for (let k = Math.max(0, Math.floor(Math.sqrt(z / RG) - .5)); k < NR && last < 1 - 1e-9; k++) {
      const edge = (k + .5) ** 2 * RG, c = k === NR - 1 ? 1 : edge > z ? below(Math.sqrt(edge * edge - z * z)) : 0;
      out[k]! += mass * (c - last); last = c;
    }
  }
  return out;
}

/**
 * The distribution of |z_r| for every LUT row of band `band`: the weights at the
 * footprint whose sigma_u is that row's (bisection on the band's own
 * spectrum and lacunarities, unsheared frame: a stretch only rescales the footprint).
 */
export function gamerWeights(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak' | 'topNu' | 'sheets'>, ratio: number, band: number, fp: number) {
  const sp = gamerSpectrum(g, ratio); let unresolved = 0;
  const parts = gamerSums(g, band), sums = parts.map(pair => pair.map(j => {
    const k = band * GAMER_BAND + j, w = gamerResolve(fp * sp.f[k]!), a = sp.band[k]! * GAMER_OCTAVE_RMS;
    unresolved += (1 - w * w) * a * a / parts.length;
    return w * sp.band[k]!;
  }));
  return { sums, su: Math.min(1, Math.sqrt(unresolved)) };
}
function gamerResolvedMass(g: Pick<GamerParams, 'nu' | 'nuSmall' | 'fBreak' | 'topNu' | 'sheets'>, ratio: number, band: number, n = LUT_N) {
  return Array.from({ length: n }, (_, j) => {
    let lo = -9, hi = 4;
    for (let it = 0; it < 60; it++) { const mid = 0.5 * (lo + hi); if (gamerWeights(g, ratio, band, 10 ** mid).su < rowSigma(j, n)) lo = mid; else hi = mid; }
    return gamerLengthMass(gamerWeights(g, ratio, band, 10 ** (0.5 * (lo + hi))).sums);
  });
}

/** Filter table for one parameter set and band. Each part is made when first read: rows of ln G, the distribution of
 * |z_r| per row (0.3 s a band) and ln of the means M. */
export class GamerTable {
  private rows: (Float64Array | undefined)[] = [];
  private means?: Float64Array;
  constructor(private g: GamerParams, private ratio: number, private band: number) {}
  row(j: number) { return this.rows[j] ??= gamerRow(this.g, rowSigma(j), gamerSums(this.g, this.band).length); }
  get mass() {
    const { g, ratio, band } = this, key = `${g.nu}|${g.nuSmall}|${g.fBreak}|${g.topNu}|${ratio}|${band}|${gamerSums(g, band).length}`;
    let mass = massCache.get(key);
    if (!mass) massCache.set(key, mass = gamerResolvedMass(g, ratio, band, LUT_N));
    return mass;
  }
  /** M of every row, measured: 4 million reads of the noise. */
  measured() { return this.mass.map((mass, j) => this.row(j).reduce((s, v, i) => s + mass[i]! * Math.exp(v), 0)); }
  /** Those of both noises of the engine come with the page (gamer-mean.json, tools/gamer-lut.ts). */
  get lnMean() {
    const own = this.g.sheets === undefined ? baked : baked.lanes, known = gamerMeanKey(this.g, this.ratio) === own.of[this.band] && (own === baked || this.g.sheets === GAMER_LANES.sheets);
    return this.means ??= Float64Array.from(known ? own.mean[this.band]! : this.measured(), Math.log);
  }
}
export const gamerMeanKey = (g: GamerParams, ratio: number) => [g.nu, g.nuSmall, g.fBreak, g.topNu, g.alpha, g.floor, ratio].join('|');
const massCache = new Map<string, Float64Array[]>();
const tables = new Map<string, GamerTable>();
/** g: one band's own transform (gamerBandOf). */
export function gamerTable(g: GamerParams, ratio = 2, band = 0): GamerTable {
  const key = `${gamerMeanKey(g, ratio)}|${band}|${gamerSums(g, band).length}`;
  let t = tables.get(key);
  if (!t) tables.set(key, t = new GamerTable(g, ratio, band));
  return t;
}

/** ln(G / M) at (z_r, sigma_u), bilinear over LUT rows: the CPU twin of the LUT read. */
export const gamerLogPhi = (s: GamerSample, g: GamerParams, ratio = 2, band = 0) => lnPhi(gamerTable(g, ratio, band), s);
function lnPhi(t: GamerTable, s: GamerSample) {
  const n = LUT_N, y = Math.min(n - 1, Math.max(0, s.su * (n - 1))), j = Math.min(n - 2, Math.floor(y)), f = y - j, ln = t.lnMean;
  const a = gridAt(t.row(j), s.zr) - ln[j]!, b = gridAt(t.row(j + 1), s.zr) - ln[j + 1]!;
  return a + f * (b - a);
}

/** What a read needs of the parameters, kept for the last ones asked: thousands of reads come in a row. */
let kept: { g: GamerParams; of: string; ratio: number; spectrum: ReturnType<typeof gamerSpectrum>; tables: GamerTable[] } | undefined;
function keptFor(g: GamerParams, ratio: number) {
  if (kept?.g === g && kept.ratio === ratio && (g === GAMER_DEFAULTS || kept.of === JSON.stringify(g))) return kept;
  return kept = { g, of: JSON.stringify(g), ratio, spectrum: gamerSpectrum(g, ratio), tables: Array.from({ length: GAMER_BANDS }, (_, b) => gamerTable(gamerBandOf(g, b), ratio, b)) };
}

/** Unit-mean filtered density at a sample. */
export function gamerPhi(s: GamerSample | GamerSample[], g: GamerParams, ratio = 2) {
  const { tables } = keptFor(g, ratio);
  return Math.exp(Array.isArray(s) ? s.reduce((t, x, b) => t + lnPhi(tables[b]!, x), 0) : lnPhi(tables[0]!, s));
}

/** Gaussian-closure normaliser E[T(|z|)], z two N(0, 1) (reference only: the field uses the measured means). */
export const gamerMean = (g: GamerParams) => gamerG(0, 1, g);

// LUT layout (rgba16float 3D, LUT_N x LUT_N x LUT_NA, mip 0 only):
//   x: u = sqrt(|z_r| / LUT_ZMAX)  (dense near 0, where the filaments are)
//   y: sigma_u in [0, 1], row j at sigma_u = j / (LUT_N - 1), texel coordinate (sigma_u (LUT_N - 1) + .5) / LUT_N
//   z: band b at w = (b + 0.5) / LUT_NA, baked at that band's alpha and floor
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
/** Mean of exp(read) over a distribution on the |z_r| grid. */
export function rowReadMean(row: ArrayLike<number>, mass: Float64Array, n: number) {
  let s = 0;
  for (let i = 0; i < NR; i++) if (mass[i]! > 0) s += mass[i]! * Math.exp(gamerLutRowRead(row, i * i * RG, n));
  return s;
}
export function gamerLut(g: GamerParams, ratio = 2, n = LUT_N, na = LUT_NA) {
  const out = new Float32Array(4 * n * n * na);
  for (let k = 0; k < na; k++) {
    const t = gamerTable(gamerBandOf(g, k), ratio, k);
    for (let j = 0; j < n; j++) {
      const row = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, zr = LUT_ZMAX * u * u;
        row[i] = f16Round(gridAt(t.row(j), zr) - t.lnMean[j]!);
      }
      // The last row (nothing resolved) is exactly 0 already.
      for (let it = 0; it < 3 && j < n - 1; it++) {
        const c = Math.log(rowReadMean(row, t.mass[j]!, n));
        for (let i = 0; i < n; i++) row[i] = f16Round(row[i]! - c);
      }
      for (let i = 0; i < n; i++) out[4 * (i + n * (j + n * k))] = row[i]!;
    }
  }
  return out;
}

/** Continuous LUT coordinates for a sample (same mapping as the shader, before clamping). */
export function gamerLutCoord(s: GamerSample, band: number) {
  return [Math.sqrt(Math.min(Math.abs(s.zr), LUT_ZMAX) / LUT_ZMAX), (s.su * (LUT_N - 1) + 0.5) / LUT_N, (band + 0.5) / LUT_SLICES] as const;
}
