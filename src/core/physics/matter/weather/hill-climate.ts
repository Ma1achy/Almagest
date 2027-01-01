import { exp } from '../../../math/det';
import { clamp } from '../../../math/vec';

const RISE_M = 700, WETTER = 0.95;
// source: sub-grid orographic windward lift and lee drying along the solved wind (Smith & Barstad 2004)
export const climbOf = (riseM: number) => clamp(riseM / RISE_M, -0.7, 0.9);
export const rainOfClimb = (climb: number) => exp(WETTER * climb);

// source: Smith & Barstad 2004, water stays in the air some 1000 s before it falls out, at 20 m/s; a rise on a shorter way than this is not felt by the rain
export const FALLS_WITHIN_KM = 20;
// source: Smith & Barstad 2004 as above; the mean of exp(x) over a normal x of spread s is exp(s^2 / 2), and is taken off, so that the hills share out the rain of the solved map and make none
export function shareOfRain(riseM: number, spreadM: number): number {
  const spread = WETTER * spreadM / RISE_M;
  return rainOfClimb(climbOf(riseM)) * exp(-0.5 * spread * spread);
}

const SUN_TAKEN = 0.5, STILL_AIR_WM2K = 5, MOVED_AIR_WM2K = 20;
// source: ESTIMATE, half of the light above the air warms a slope, and ground gives heat to the air at 5 W/m2 K by its own glow and 20 by wind at one bar; K
export function warmerBySlope(sunWm2: number, faces: number, flat: number, pressurePa: number): number {
  return SUN_TAKEN * sunWm2 / Math.PI * (Math.max(faces, 0) - Math.max(flat, 0)) / (STILL_AIR_WM2K + MOVED_AIR_WM2K * pressurePa / 101325);
}
