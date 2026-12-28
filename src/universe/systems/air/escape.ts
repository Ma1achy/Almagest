import * as det from '../../../core/math/det';
import { EARTH_KG, EARTH_M } from '../record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';

// source: Watson et al. energy-limited escape, 10% efficiency prior.
// XUV saturation 10^-3 for 0.1 Gyr, then t^-1.23 after Ribas et al. (2005), from memory.
export function escapedShare(massEarth: number, radiusEarth: number, fluxEarth: number, ageGyr: number) {
  const exposureGyr = Math.min(ageGyr, .1) + .1 * (1 - det.pow(Math.max(1, ageGyr / .1), -.23)) / .23;
  const energyJm2 = .1 * 1361 * fluxEarth * .001 * exposureGyr * 3.15576e16;
  return Math.PI * det.whole(radiusEarth * EARTH_M, 3) * energyJm2 / (G * det.whole(massEarth * EARTH_KG, 2));
}
