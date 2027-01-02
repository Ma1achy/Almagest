import * as det from '../../math/det';
import { solarMassG } from '../constants';
// source: Kim & Ostriker 2015 ApJ 802 99: shell formation in even gas; kyr, H per cm^3, E in 1e51 erg
export const shellTime = (n: number, E = 1) => 44 * det.pow(E, 0.22) * det.pow(n, -0.55);
// source: 1 pc per kyr in km/s
export const KMS = 977.8;
const ejecta = (E: number, M: number) => Math.sqrt(10 * E * 1e51 / (3 * M * solarMassG)) / 1e5;
// source: free expansion joined to Sedov-Taylor, then the snowplough of Kim & Ostriker 2015; pc from kyr, ejecta M in Msun
export function blastRadius(t: number, n: number, E = 1, M = 1.4): number {
  const ts = shellTime(n, E);
  if (t > ts) return blastRadius(ts, n, E, M) * det.pow((t / ts), (2 / 7));
  return det.pow((det.whole((ejecta(E, M) * t / KMS), -5) + det.whole((5 * det.pow((E / n), 0.2) * det.pow(t, 0.4)), -5)), -0.2);
}
// source: case B at 10^4 K, 0.45 H-alpha photons of 3.03e-12 erg for each ionising photon taken
export const HA_PER_PHOTON = 1.37e-12;
