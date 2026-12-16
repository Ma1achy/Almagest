import { stellarColourGrid } from '../spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, LUT_AGE } from '../generated/config';

export function maxPhysicalStarLum1e6LsunR(logAge: number): number {
  if (logAge >= 9.35) return 0.014;
  if (logAge >= 8.4) {
    const t = (9.35 - logAge) / 0.95;
    return 0.014 + 0.046 * t * t;
  }
  const t = Math.min(Math.max((8.4 - logAge) / 2.0, 0.0), 1.0);
  return 0.060 + 0.42 * t * t;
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
  return Float64Array.from({length: bins}, (_, i) =>
    sampleStarPowerLawLf((i + .5) / bins, 10) / peak);
})();
const totalWeight = lfWeights.reduce((sum, l) => sum + l, 0);
export function unresolvedMoment(resolvedLight: number): number {
  let remaining = totalWeight * (1 - resolvedLight);
  let first = 0, second = 0;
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
  const colour = Math.min(.8, Math.max(.3, -2.5 * Math.log10(g / i)));
  const magnitude = -3.48 + 2.48 * colour;
  return 10 ** (.4 * (4.65 - magnitude)) / (1e6 * i);
}

const colour = stellarColourGrid();
const fullMoment = unresolvedMoment(0);
export function fluctuationGrid(logAge: number, iz: number, ia: number) {
  // Young associations still include rare supergiants outside the
  // quiescent calibration. Allow luminous intermediate-age giants to
  // contribute up to 1.6 Gyr before applying the quiescent relation alone.
  const t = Math.max(0, Math.min(1, (logAge - 8.1) / 1.1));
  return (1 - t) * fullMoment * maxPhysicalStarLum1e6LsunR(logAge)
    + t * fluctuationLuminosity(colour.g[iz]![ia]!, colour.i[iz]![ia]!);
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

// The LF above is importance sampled. Integrate it in descending tracer
// rank, excluding the exact amount already in the bright catalogue.
// Each successive stratum has four times the number of spatial samples.
// A parent therefore carries one star plus four identical child budgets.
export const FIELD_LEVELS = 8;
export function fieldLightShares(catalogue: number) {
  // Draw each quartile once in the four sibling cells, in a seeded
  // permutation. Keep the sharp giant branch inside the brightest bin.
  const quartiles = new Float64Array(4*FIELD_LEVELS);
  const shares = new Float64Array(FIELD_LEVELS);
  let skip = totalWeight * catalogue;
  const remaining = totalWeight - skip;
  for (let j = 0; j < lfWeights.length; j++) {
    const weight = lfWeights[lfWeights.length - 1 - j]!;
    const used = Math.min(skip, weight);
    skip -= used;
    const q = Math.floor(j * quartiles.length / lfWeights.length);
    const light = (weight - used) / remaining;
    quartiles[q]! += light;
    shares[q>>2]! += light;
  }
  for (let q=0; q<quartiles.length; q++) {
    quartiles[q] = 4*quartiles[q]! / (shares[q>>2] || 1);
  }
  return {shares,quartiles};
}
