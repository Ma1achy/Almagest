import { fresnel } from '../fresnel.twin';
import { standardPressurePa } from '../../constants';

// source: existing seawater broadband index in the sea optics, 1.34 versus 1.333 for pure water.
export const seawaterIndex = 1.34;

// source: existing sea-world maker covers 0.50–0.92 of the surface with water.
export const meanSeaCover = (0.50 + 0.92) / 2;
// source: ESTIMATE from the climate solver's initial cloudy share, 0.42, within the possible range 0–1.
export const initialWetCloudShare = 0.42;
// source: ESTIMATE, broadband soil reflection in the existing climate law ranges from 0.15 when wet to 0.33 when dry.
export const wetSoilReflectance = 0.15;
export const drySoilReflectance = 0.33;

// source: projected-area weighting 2μ dμ on a sphere, with midpoint quadrature of the unpolarised Fresnel law.
const COSINE_BANDS = 128;
const calmSea = Array.from({ length: COSINE_BANDS }, (_, band) => {
  const cosine = (band + 0.5) / COSINE_BANDS;
  return 2 * cosine * fresnel(cosine, seawaterIndex) / COSINE_BANDS;
}).reduce((sum, light) => sum + light, 0);

// source: ESTIMATE, existing climate broadband two-way transmittance: gas backscatter 0.03–0.095 at one atmosphere (red to solar); cloud return 0.232–0.452 (overhead to grazing).
export function planetAlbedo(groundReflectance: number, pressurePa: number, red: number, cloudShare: number, cosine: number): number {
  const redShare = Math.min(1, Math.max(0, red));
  const gas = Math.min(0.65, Math.max(0, (0.095 + (0.03 - 0.095) * redShare) * (pressurePa / standardPressurePa)));
  const clear = gas + (1 - gas) * (1 - gas) * 0.92 * groundReflectance;
  const cloud = 0.232 + 0.22 * (1 - Math.min(cosine, 1));
  return (1 - cloudShare) * clear + cloudShare * (cloud + (1 - cloud) * (1 - cloud) * 0.95 * groundReflectance);
}

// source: ESTIMATE, the catalogue has no surface map yet. Use calm open water and the middle of the soil range 0.15–0.33.
// source: the incident-flux-weighted mean cosine is ∫₀¹ 2μ² dμ = 2/3.
export function seaWorldAlbedo(pressurePa: number, red = 0, waterShare = meanSeaCover): number {
  const ground = calmSea * waterShare + (wetSoilReflectance + drySoilReflectance) / 2 * (1 - waterShare);
  return planetAlbedo(ground, pressurePa, red, initialWetCloudShare, 2 / 3);
}
