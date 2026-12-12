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

/**
 * Continuous 3.5-decade Kroupa/Chabrier + RGB-tip / AGB / OB-supergiant power-law stellar luminosity draw:
 * spans ~3,000:1 between the abundant faint main-sequence/subgiant carpet and rare supergiant beacons so stars
 * NEVER cluster at a single uniform apparent brightness or size at any viewing distance!
 */
export function sampleStarPowerLawLf(uLf: number, logAge: number): number {
  const u = Math.min(Math.max(uLf, 0.0), 1.0);
  const beacon = u > 0.962 ? 8.5 * Math.pow((u - 0.962) / 0.038, 2.25) : 0.0;
  const giant = 1.65 * Math.pow(u, 5.2);
  const subgiant = 0.52 * Math.pow(u, 1.95);
  return maxPhysicalStarLum1e6LsunR(logAge) * (0.035 + subgiant + giant + beacon);
}

// Tonry & Schneider (1988), AJ 96, 807. The starfield sampler returns
// relative weights. Normalise its brightest quantile to the physical ceiling,
// then assign the brightest share of the light to the explicit star catalogue.
// The LF shape is separable in age, so only one quadrature is needed per scene.
export function unresolvedMoment(resolvedLight: number): number {
  const bins = 4096;
  const peak = sampleStarPowerLawLf(1, 10);
  const weights = Float64Array.from({length: bins}, (_, i) =>
    sampleStarPowerLawLf((i + .5) / bins, 10) / peak);
  let remaining = weights.reduce((sum, l) => sum + l, 0) * (1 - resolvedLight);
  let first = 0, second = 0;
  for (const l of weights) {
    const light = Math.min(remaining, l);
    first += light;
    second += light * l;
    remaining -= light;
    if (remaining <= 0) break;
  }
  return first > 0 ? second / first : 0;
}

// The CPU still needs bolometric corrections. Reuse the fourth continuum
// lane only in the GPU copy, where RGB already contains the band integrals.
// All stars within an age/metallicity bin share its continuum colour, hence
// Lbar_band = Lbar_r * SED_band / SED_r. There is no isochrone in the LUT.
export function stellarGpuTable(lut: Float32Array, resolvedLight: number) {
  const gpu = lut.slice();
  const moment = resolvedLight === 1 ? 0 : unresolvedMoment(resolvedLight);
  for (let i = 0; i < BAND_LUT_N_AGE; i++) {
    gpu[4 * (BAND_LUT_HEADER_VEC4S + i) + 3] =
      moment * maxPhysicalStarLum1e6LsunR(lut[LUT_AGE + i]!);
  }
  return gpu;
}
