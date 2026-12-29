/**
 * Resolved stars of the diffuse stellar population.
 *
 * The world-space camera octree samples the faint population below
 * the bright catalogue. Its members share the existing stellar budget.
 * The detector partitions each member into a resolved point and an
 * unresolved deposit before projection, so there is no screen-space
 * redistribution of nebular light or dust-scattered continuum.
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

// Use G as a proxy for r in the local population. A cell samples the
// cumulative number density down to its faintest tracer. Deeper octaves
// extend down the main sequence as the sampled volume decreases.
const solarG = 4.67;
export const faintCeiling = 1e-6 * 10 ** (.4 * (solarG - LF_TOP));

export function sampleLocalStar(rank: number, faintLum: number) {
  const { brighter } = starCountTables;
  const faint = Math.min(LF_N - 1, Math.max(0,
    (solarG - 2.5 * Math.log10(faintLum * 1e6) - LF_M0) / LF_DM));
  const j = Math.min(LF_N - 2, Math.floor(faint));
  const count = brighter[j]! + (faint - j) * (brighter[j + 1]! - brighter[j]!);
  const target = (1 - rank) * count;
  let i = 1;
  while (i < LF_N - 1 && brighter[i]! < target) i++;
  const width = brighter[i]! - brighter[i-1]!;
  const fraction = width > 0 ? (target - brighter[i-1]!) / width : 0;
  const magnitude = Math.max(LF_TOP, LF_M0 + (i - 1 + fraction) * LF_DM);
  return 1e-6 * 10 ** (.4 * (solarG - magnitude));
}
