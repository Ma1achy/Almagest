import * as det from '../core/math/det';
const ARCSEC_PER_RAD = 648000 / Math.PI;

export const nmgyOfMagnitude = (magnitudeAb: number) => det.pow10(0.4 * (22.5 - magnitudeAb));
export const magnitudeOfNmgy = (nmgy: number) => 22.5 - 2.5 * det.log10(nmgy);
export const coneArcsec2 = (halfAngleRad: number) => 2 * Math.PI * (1 - det.cos(halfAngleRad)) * (ARCSEC_PER_RAD * ARCSEC_PER_RAD);

// source: smoothstep over the first factor of two in flux above the cut, shared with the catalogue mean.
export function atLimit(magnitude: number, limit: number) {
  const weight = Math.max(0, Math.min(1, det.pow10(.4 * (limit - magnitude)) - 1));
  return weight * weight * (3 - 2 * weight);
}
