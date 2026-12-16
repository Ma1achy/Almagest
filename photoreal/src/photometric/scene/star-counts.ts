/**
 * Resolved stars of the diffuse stellar population.
 *
 * Diffuse splats supply the sampled population. Hipparcos replaces the
 * expected bright tail at its measured flux.
 * Seen from inside the galaxy most of that light is in stars an instrument
 * resolves: the split depends on each star's distance, the dust in front of
 * it and the instrument's limiting flux, never on proximity alone. The raster
 * splits each stellar chord at its own depth and extinction (tile-radiative-
 * raster.wgsl, `split_resolved`); the sky pass draws the resolved part as
 * point stars from a world-keyed rank grid (sky-layers.wgsl,
 * `population_stars`). Each pixel funds its share of the actual sampled stars.
 *
 * Luminosity function: the solar-neighbourhood number density per unit
 * absolute G magnitude, a smooth fit through Wielen, Jahreiss & Krueger
 * (1983) and Jahreiss & Wielen (1997) for M < 5, and the Gaia Catalogue of
 * Nearby Stars (Gaia Collaboration, Smart et al. 2021, A&A 649, A6, fig. 22)
 * for the lower main sequence. Units: log10 stars pc^-3 mag^-1.
 * Stars brighter than `LF_TOP` belong to the explicit catalogue
 * (populations.ts, `resolvedStarFracOf`), so the diffuse LF stops there.
 */

export const LF_M0 = -8;
export const LF_DM = 1;
export const LF_N = 25;
/** Brightest absolute G magnitude the diffuse population holds. */
export const LF_TOP = -2.5;

// M_G = -8 .. 16 in steps of 1.
const LOG_PHI = [
  -9.5, -9.0, -8.4, -7.8, -7.2, -6.6, -6.1, -5.6, -4.9, -4.1, -3.6, -3.25, -2.85,
  -2.55, -2.4, -2.35, -2.3, -2.2, -2.1, -2.0, -1.95, -1.9, -1.95, -2.0, -2.1,
];

function logPhi(m: number) {
  const x = (m - LF_M0) / LF_DM;
  const i = Math.min(LF_N - 2, Math.max(0, Math.floor(x)));
  const f = Math.min(1, Math.max(0, x - i));
  return LOG_PHI[i]! + f * (LOG_PHI[i + 1]! - LOG_PHI[i]!);
}

/**
 * Cumulative tables per unit light, in units of the light of one M = 0
 * star: `brighter[i]` stars, `light[i]` light fraction and `square[i]` the
 * sum of squared luminosities (M = 0 units, for confusion noise) of stars
 * brighter than M = LF_M0 + i LF_DM.
 */
export const starCountTables = (() => {
  const step = .01;
  const brighter = new Float64Array(LF_N);
  const light = new Float64Array(LF_N);
  const square = new Float64Array(LF_N);
  let n = 0, l = 0, q = 0, total = 0;
  for (let m = LF_M0 - 2; m < LF_M0 + (LF_N - 1) * LF_DM + 2; m += step) {
    const mid = m + step / 2;
    if (mid >= LF_TOP) total += 10 ** logPhi(mid) * 10 ** (-.4 * mid) * step;
  }
  let edge = 0;
  for (let m = LF_M0 - 2; edge < LF_N; m += step) {
    const at = LF_M0 + edge * LF_DM;
    if (m + step / 2 > at) {
      brighter[edge] = n / total;
      light[edge] = l / total;
      square[edge] = q / total;
      edge++;
      m -= step;
      continue;
    }
    const mid = m + step / 2;
    if (mid >= LF_TOP) {
      const phi = 10 ** logPhi(mid) * step;
      n += phi;
      l += phi * 10 ** (-.4 * mid);
      q += phi * 10 ** (-.8 * mid);
    }
  }
  return { brighter, light, square, starsPerM0Light: n / total };
})();

export const STAR_FIELD_HEADER = 96;

/** Most stars drawn per pixel. Stars are drawn down to the frame's
 * isolated detection limit, and in crowded fields down to this density:
 * fainter stars blend into a texture whose fluctuation is dominated by the
 * brightest of them, so at about one star per two pixels the remaining
 * light is smooth to within its own shot noise. */
export const STAR_PIXEL_CAP = .5;

/** Nyquist reconstruction of a point source: Gaussian sigma (px) for a
 * 2 px FWHM before pixel integration, including the instrument's core. */
export const STAR_NYQUIST_SIGMA = 2 / 2.354820045;
/** Point-source reconstruction once the instrument alone is well sampled. */
export const STAR_MIN_SIGMA = .35;
export function starPsfSigma(instrumentSigmaPx: number) {
  return Math.sqrt(Math.max(STAR_NYQUIST_SIGMA ** 2 - instrumentSigmaPx ** 2, STAR_MIN_SIGMA ** 2));
}

export interface StarFieldCatalogue { sun: readonly [number, number, number]; limitV: number; a0: number; heightKpc: number }

/** Uniform header of the per-pixel star field buffer. */
export function starFieldHeader(enabled: boolean, pcPerUnit: number, psfSigmaPx = STAR_NYQUIST_SIGMA,
  catalogue?: StarFieldCatalogue) {
  const h = new Float32Array(STAR_FIELD_HEADER);
  h[0] = enabled || catalogue ? 1 : 0;
  h[1] = pcPerUnit;
  h[2] = enabled ? STAR_PIXEL_CAP : 0;
  h.set(catalogue ? [...catalogue.sun, catalogue.limitV, catalogue.a0, catalogue.heightKpc] : [0, 0, 0, -99, 0, 0], 84);
  h[90] = psfSigmaPx;
  h[3] = LF_M0;
  h[4] = LF_DM;
  h[5] = LF_N;
  for (let i = 0; i < LF_N; i++) {
    h[8 + i] = starCountTables.brighter[i]!;
    h[8 + LF_N + i] = starCountTables.light[i]!;
    h[8 + 2 * LF_N + i] = starCountTables.square[i]!;
  }
  return h;
}
