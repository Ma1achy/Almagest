import { inverse } from '../../../../core/math/inverse';
import { cie, xyzToRgb } from '../../../../core/physics/light/cie';
import { planckUm } from '../../../../core/physics/light/planck';
import { depthAt, OZONE } from '../../../../core/physics/light/gas/depths';

// source: sky-light/inputs.py, four-band fit to the CIE observer in planet-air §5.
export const skyBandsUm = [0.429, 0.473, 0.561, 0.627] as const;

// source: OURS, what air sends back of its star, or lets through, in wavelength: grey haze, fine haze, Rayleigh's gas and the ozone; read at four bands it is known everywhere between
const WAYS = [() => 1, (um: number) => um ** -2, (um: number) => um ** -4, (um: number) => depthAt(OZONE, um)];
// source: ESTIMATE, beyond the near infrared and the ultraviolet those four say nothing more
const WITHIN_UM = [0.35, 1.2] as const;

const WAYS_OF_BANDS = inverse(skyBandsUm.map(um => WAYS.map(way => way(um))));

export function skyShares(um: number): number[] {
  const at = Math.min(WITHIN_UM[1], Math.max(WITHIN_UM[0], um));
  return skyBandsUm.map((_, band) => WAYS.reduce((sum, way, k) => sum + way(at) * WAYS_OF_BANDS[k]![band]!, 0));
}

export const SUN_K = 5772;
export const starShares = (um: number, kelvin = SUN_K): number[] => skyShares(um).map((share, band) => share * planckUm(um, kelvin) / planckUm(skyBandsUm[band]!, kelvin));

// source: OURS, the black body with the same blue for its red, of one star or of all together
export function starKelvin([blue = 0, , , red = 0]: readonly number[]): number {
  if (!(blue > 0 && red > 0)) return SUN_K;
  let [cold, hot] = [800, 2e5];
  for (let i = 0; i < 40; i++) {
    const middle = Math.sqrt(cold * hot);
    if (planckUm(skyBandsUm[0], middle) / planckUm(skyBandsUm[3], middle) < blue / red) cold = middle; else hot = middle;
  }
  return Math.sqrt(cold * hot);
}

const OBSERVED_UM = Array.from({ length: 81 }, (_, i) => 0.38 + 0.005 * i);
// source: CIE photopic luminosity, 683 lm/W
const LUMENS_A_STEP = 683 * 0.005;
export const skyRgb = skyBandsUm.map((_, band) => xyzToRgb([0, 1, 2].map(c => OBSERVED_UM.reduce((sum, um) => sum + cie(um)[c]! * starShares(um)[band]! * LUMENS_A_STEP, 0))));

// source: planet-air/air.py, quadratic spacing about the forward peak.
export const phaseAnglesRad = Float64Array.from({ length: 1024 }, (_, i) => Math.PI * (i / 1023) ** 2);
