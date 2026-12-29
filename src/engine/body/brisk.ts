/**
 * The heat of a far sphere in a moment, for systems of many bodies, where the hour-by-hour sum of kinds/planet/land/heat.ts would hold the page for a second. The day's mean of the
 * light taken, and the swing about it less by what the ground stores: an even body answers a push of its warmth at rate w with 4 e s T^3 + G sqrt(i w). APPROXIMATE:
 * the swing keeps no lag behind the sun.
 */
import { COLUMNS, ROWS, STEFAN, type Heater, type Soil } from '../../kinds/planet/land/heat';

/** As groundHeat, for one soil. */
export function briskHeat(suns: readonly Heater[], spin: number, soil: Soil): Float32Array {
  const out = new Float32Array(ROWS * COLUMNS), taken = new Float64Array(COLUMNS), n = COLUMNS - 1;
  for (let r = 0; r < ROWS; r++) {
    const lat = (r / (ROWS - 1) - .5) * Math.PI, sin = Math.sin(lat), cos = Math.cos(lat);
    let mean = 0;
    for (let c = 0; c < COLUMNS; c++) {
      taken[c] = suns.reduce((a, s, k) => a + soil.takes[k]! * s.watts * Math.max(sin * s.sinLatitude + cos * Math.sqrt(Math.max(1 - s.sinLatitude ** 2, 0)) * Math.cos(2 * Math.PI * c / n - s.longitude), 0), 0);
      if (c < n) mean += taken[c]! / n;
    }
    const warm = Math.max(Math.sqrt(Math.sqrt(mean / (soil.emits(150) * STEFAN))), 5), e = soil.emits(warm) * STEFAN, back = 4 * e * warm ** 3, store = soil.inertia * Math.sqrt(Math.abs(spin) / 2), k = back / Math.hypot(back + store, store);
    for (let c = 0; c < COLUMNS; c++) out[r * COLUMNS + c] = Math.min(3000, Math.max(5, Math.sqrt(Math.sqrt(Math.max(mean + (taken[c]! - mean) * k, 0) / e))));
  }
  return out;
}
