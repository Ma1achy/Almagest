// GAMER dust structure (Groeneboom & Dahle 2014, ApJ 783, 138, eq. 3).
// GPU twin: dust-field.wgsl (gamer_noise, gamer_sum, gamer_phi). Keep in step.
//
//   s(x)   = sum_k a_k P(R_k f_k x + o_k),   a_k = f_k^-nu        (fractal sum)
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

import { DUST_OCTAVES, OCTAVE_OFFSETS, OCTAVE_ROTATIONS, dustFrame, type DustFieldParams, type ShearFn } from './field';

/** Single-octave rms of gamerNoise, measured over 4e5 uniform points (0.2700). */
export const GAMER_OCTAVE_RMS = 0.27;


/** Structure parameters. Pre-calibration defaults: noise-fit library medians (its transform convention). */
export interface GamerParams {
  /** Amplitude spectral index: a_k = f_k^-nu. */
  nu: number;
  /** Filament sharpness (power of the inverse transform). */
  alpha: number;
  /** Core floor of the inverse transform, in standardised units. */
  floor: number;
}
export const GAMER_DEFAULTS: GamerParams = { nu: 0.78, alpha: 2.4, floor: 0.22 };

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
  for (const oc of DUST_OCTAVES) { f.push(v); v *= ratio * oc.ratioScale; }
  return f;
}

/** Amplitudes a_k = f_k^-nu and the full-spectrum standard deviation of s. */
export function gamerSpectrum(nu: number, ratio: number) {
  const f = gamerFrequencies(ratio);
  const a = f.map(v => v ** -nu);
  const total = Math.sqrt(a.reduce((s, v) => s + v * v, 0)) * GAMER_OCTAVE_RMS;
  return { f, a, total };
}

/**
 * Resolution weight of an octave whose period spans `width` footprints^-1
 * (width = footprint * frequency / period). Fully resolved below 1/8,
 * gone at 1/4: the inversion sharpens zero crossings well below the
 * octave's period, so keep two octaves of margin before Nyquist.
 */
export function gamerResolve(width: number) {
  const t = Math.min(1, Math.max(0, (width - 0.125) / 0.125));
  return 1 - t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- field

export interface GamerSample { zr: number; su: number }

/**
 * Resolved standardised sum z_r and unresolved standard deviation sigma_u at
 * a world point for a footprint (scene units). A partially resolved octave
 * contributes w a P to z_r and (1 - w^2) a^2 rms^2 to the unresolved variance.
 */
export function gamerSum(p: DustFieldParams, g: GamerParams, world: readonly [number, number, number], footprint: number, shear?: ShearFn): GamerSample {
  const { q, stretch } = dustFrame(p, world, shear);
  const { f, a, total } = gamerSpectrum(g.nu, p.ratio);
  const x = q[0] / p.topPeriod, y = q[1] / p.topPeriod, zq = q[2] / p.topPeriod;
  const fp = footprint / p.topPeriod;
  let sum = 0, unresolved = 0;
  for (let k = 0; k < DUST_OCTAVES.length; k++) {
    const oc = DUST_OCTAVES[k]!;
    const w = gamerResolve(fp * Math.max(stretch, p.vertical * oc.vertical) * f[k]!);
    const ak = a[k]!;
    unresolved += (1 - w * w) * ak * ak;
    if (w <= 0) continue;
    const R = OCTAVE_ROTATIONS[k]!, o = OCTAVE_OFFSETS[k]!;
    const px = x * f[k]!, py = y * f[k]!, pz = zq * oc.vertical * f[k]!;
    sum += w * ak * gamerNoise(
      R[0]! * px + R[1]! * py + R[2]! * pz + 17 * o[0]! + 31 * p.phase[0]!,
      R[3]! * px + R[4]! * py + R[5]! * pz + 17 * o[1]! + 31 * p.phase[1]!,
      R[6]! * px + R[7]! * py + R[8]! * pz + 17 * o[2]! + 31 * p.phase[2]!);
  }
  return { zr: sum / total, su: Math.min(1, Math.sqrt(unresolved) * GAMER_OCTAVE_RMS / total) };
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

/** M = E[T(z)], z ~ N(0, 1): the normaliser, so the field is unit mean at every footprint. */
export const gamerMean = (g: GamerParams) => gamerG(0, 1, g);

/** Unit-mean filtered density at a sample. */
export const gamerPhi = (s: GamerSample, g: GamerParams) => gamerG(s.zr, s.su, g) / gamerMean(g);

// LUT layout (rgba16float 3D, LUT_N x LUT_N x LUT_NA, mip 0 only):
//   x: u = sqrt(|z_r| / LUT_ZMAX)  (dense near z = 0, where the filaments are)
//   y: v = sigma_u                  in [0, 1]
//   z: w = (alpha - LUT_A0) / LUT_ASPAN
//   r: ln(G / M) for the shared floor; g, b, a unused.
// Texel centres at (i + 0.5) / LUT_N; the shader clamps to the centre range.
export const LUT_N = 64, LUT_NA = 16, LUT_ZMAX = 8, LUT_A0 = 0.5, LUT_ASPAN = 4;

export function gamerLut(floor: number, n = LUT_N, na = LUT_NA) {
  const out = new Float32Array(4 * n * n * na);
  for (let k = 0; k < na; k++) {
    const g: GamerParams = { nu: 0, floor, alpha: LUT_A0 + LUT_ASPAN * (k + 0.5) / na };
    const m = gamerMean(g);
    for (let j = 0; j < n; j++) {
      const su = (j + 0.5) / n;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, zr = LUT_ZMAX * u * u;
        out[4 * (i + n * (j + n * k))] = Math.log(gamerG(zr, su, g) / m);
      }
    }
  }
  return out;
}

/** Continuous LUT coordinates for a sample (same mapping as the shader, before clamping). */
export function gamerLutCoord(s: GamerSample, alpha: number) {
  return [Math.sqrt(Math.min(Math.abs(s.zr), LUT_ZMAX) / LUT_ZMAX), s.su, (alpha - LUT_A0) / LUT_ASPAN] as const;
}
