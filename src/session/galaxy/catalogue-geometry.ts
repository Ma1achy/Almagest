import { PC_PER_KM } from '../../core/physics/frames/coordinates';
import { lightSpeedKmS as C } from '../../core/physics/cosmology/numbers';
import { YEAR_S } from '../../universe/time/clock';
import type { View } from '../../universe/sky';

export const metresPerMpc = 1e9 / PC_PER_KM;
// source: distance travelled by light in a Julian year
export const lightYears = (mpc: number) => mpc * metresPerMpc / (C * 1000 * YEAR_S);
export function viewAxes(v: View) {
  return [0, 3, 6].map(o => [0, 1, 2].map(i => v.axes.reduce((s, a, j) => s + a[i]! * v.rotation[o + j]!, 0)));
}
