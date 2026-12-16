import sed from '../default_sed_v2.json';
import { stellarML } from '../physics/galaxy-model';
import { stellarColourGrid } from '../spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, LUT_AGE } from '../generated/config';

export function maxPhysicalStarLum1e6LsunR(logAge: number): number {
  if (logAge >= 9.35) return 0.014;
  if (logAge >= 8.4) {
    const t = (9.35 - logAge) / 0.95;
    return 0.014 + 0.046 * t * t;
  }
  const t = Math.min(Math.max((8.4 - logAge) / 2.0, 0.0), 1.0);
  return 0.06 + 0.42 * t * t;
}

// Importance-sampled catalogue weights. The SSP carries the numerous
// low-mass stars, so quantiles here are tracer ranks, not number counts.
// Extend the bottom third down the main sequence (L scales roughly as
// M^4), joining the giant branch without a floor of equal luminosities.
export function mainSequenceWeight(rank: number): number {
  const t = Math.min(1, Math.max(0, 3 * rank));
  return (0.03 + 0.97 * t) ** 4;
}

export function sampleStarPowerLawLf(uLf: number, logAge: number): number {
  return maxPhysicalStarLum1e6LsunR(logAge) * relativeStarLuminosity(uLf);
}

export function relativeStarLuminosity(uLf: number): number {
  const u = Math.min(Math.max(uLf, 0.0), 1.0);
  const beacon = u > 0.962 ? 8.5 * Math.pow((u - 0.962) / 0.038, 2.25) : 0.0;
  const giant = 1.65 * Math.pow(u, 5.2);
  const subgiant = 0.52 * Math.pow(u, 1.95);
  return (0.035 + subgiant + giant + beacon) * mainSequenceWeight(u);
}

// Tonry & Schneider (1988), AJ 96, 807. The starfield sampler returns
// relative weights. Normalise its brightest quantile to the physical ceiling,
// then assign the brightest share of the light to the explicit star catalogue.
// The LF shape is separable in age, so only one quadrature is needed per scene.
const lfWeights = (() => {
  const bins = 4096;
  const peak = sampleStarPowerLawLf(1, 10);
  return Float64Array.from({ length: bins }, (_, i) => sampleStarPowerLawLf((i + 0.5) / bins, 10) / peak);
})();
const totalWeight = lfWeights.reduce((sum, l) => sum + l, 0);
export function unresolvedMoment(resolvedLight: number): number {
  let remaining = totalWeight * (1 - resolvedLight);
  let first = 0,
    second = 0;
  for (const l of lfWeights) {
    const light = Math.min(remaining, l);
    first += light;
    second += light * l;
    remaining -= light;
    if (remaining <= 0) break;
  }
  return first > 0 ? second / first : 0;
}

// Carlsten et al. (2019), eq. 5. SDSS g,i proxy for MegaCam.
// Hold at the calibration endpoints. An SSP shares one continuum
// colour, so convert the i fluctuation to solar r via Lnu_i/Lnu_r.
export function fluctuationLuminosity(g: number, i: number) {
  const colour = Math.min(0.8, Math.max(0.3, -2.5 * Math.log10(g / i)));
  const magnitude = -3.48 + 2.48 * colour;
  return 10 ** (0.4 * (4.65 - magnitude)) / (1e6 * i);
}

// Willmer (2018), Vega absolute magnitude, Cousins R.
export const SOLAR_R = 4.43;
const colour = stellarColourGrid();
const fullMoment = unresolvedMoment(0);
export function fluctuationGrid(logAge: number, iz: number, ia: number) {
  // Young associations still include rare supergiants outside the
  // quiescent calibration. Allow luminous intermediate-age giants to
  // contribute up to 1.6 Gyr before applying the quiescent relation alone.
  const t = Math.max(0, Math.min(1, (logAge - 8.1) / 1.1));
  // Blakeslee, Vazdekis & Ajhar (2001), Table 2, Cousins R as
  // a proxy for r. Interpolate the old solar sequence between 7.9
  // and 12.6 Gyr at fixed metallicity. Leave 10 Gyr out.
  const z = sed.grids.log10_z_solar[iz]!;
  const { i, t: f } = bracket([-1.7, -1.3, -0.7, -0.4, 0, 0.2], z);
  const at = (m: number[]) => m[i]! * (1 - f) + m[i + 1]! * f;
  const lower = at([-2.39, -2.08, -1.13, -0.51, 0.33, 0.68]);
  const upper = at([-1.9, -1.71, -0.95, -0.32, 0.5, 0.85]);
  const mR = lower + ((upper - lower) * (logAge - Math.log10(7.9e9))) / Math.log10(12.6 / 7.9);
  const old = Math.min(1, Math.max(0, (logAge - 9.4) / 0.45));
  return (
    old * 10 ** (0.4 * (SOLAR_R - mR) - 6) +
    (1 - old) *
      ((1 - t) * fullMoment * maxPhysicalStarLum1e6LsunR(logAge) +
        t * fluctuationLuminosity(colour.g[iz]![ia]!, colour.i[iz]![ia]!))
  );
}

// Only the GPU copy repurposes the bolometric lane.
export function stellarGpuTable(lut: Float32Array, resolvedLight: number) {
  const gpu = lut.slice();
  const fraction = unresolvedMoment(resolvedLight) / fullMoment;
  for (let z = 0; z < colour.g.length; z++) {
    for (let i = 0; i < BAND_LUT_N_AGE; i++) {
      gpu[4 * (BAND_LUT_HEADER_VEC4S + z * BAND_LUT_N_AGE + i) + 3] =
        fraction * fluctuationGrid(lut[LUT_AGE + i]!, z, i);
    }
  }
  return gpu;
}

// The catalogue LF is sampled by tracer rank, not by number. Compress
// contiguous ranks into bins preserving their first and second moments.
// The low-mass bin carries the remaining number from the SSP mass budget.
export function fieldLF(reserved: number) {
  let skip = totalWeight * reserved;
  const bins = [0, 0.008, 0.038, 0.18, 0.5, 1];
  return bins.slice(1).map((end, i) => {
    let first = 0,
      second = 0;
    for (let j = Math.round(bins[i]! * lfWeights.length); j < Math.round(end * lfWeights.length); j++) {
      const l = lfWeights[lfWeights.length - 1 - j]!;
      const use = Math.min(skip, l);
      skip -= use;
      first += l - use;
      second += (l - use) * l;
    }
    return { share: first / (totalWeight * (1 - reserved)), power: second / (first || 1) / fullMoment };
  });
}

const ages = sed.grids.log10_age_yr,
  metals = sed.grids.log10_z_solar;
const moments = metals.map((_, z) => ages.map((age, i) => fluctuationGrid(age, z, i)));
function bracket(xs: number[], x: number) {
  let i = xs.length - 2;
  while (i > 0 && xs[i]! > x) i--;
  return { i, t: Math.min(1, Math.max(0, (x - xs[i]!) / (xs[i + 1]! - xs[i]!))) };
}
export function stellarBins(lum: number, age: number, z: number, lf: ReturnType<typeof fieldLF>) {
  const a = bracket(ages, age),
    b = bracket(metals, z);
  const at = (j: number) => moments[j]![a.i]! * (1 - a.t) + moments[j]![a.i + 1]! * a.t;
  const bar = at(b.i) * (1 - b.t) + at(b.i + 1) * b.t;
  let remaining = Math.max(lf.length, Math.round((lum * 1e6 * stellarML(age, z)) / 0.4));
  return lf.map(({ share, power }, i) => {
    const light = lum * share;
    const n =
      i === lf.length - 1
        ? remaining
        : Math.min(remaining - (lf.length - i - 1), Math.max(1, Math.round(light / (bar * power || 1))));
    remaining -= n;
    return { n, lum: light / n, relativePower: light / (n * bar) };
  });
}
