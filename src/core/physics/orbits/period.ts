import { gravityM3KgS2 } from '../constants';
import { TAU } from '../../math/vec';
import type { Metres, Seconds } from '../../units';

// source: CODATA 2018, gravitational constant in m³ kg⁻¹ s⁻².
export { gravityM3KgS2 };

export const spinWay = (signedDayS: Seconds): 1 | -1 => signedDayS < 0 ? -1 : 1;

// source: Kepler's third law for the relative two-body orbit.
export function orbitalPeriodS(axisM: Metres, gravityM3S2: number): Seconds {
  return TAU * Math.sqrt(axisM * axisM * axisM / gravityM3S2);
}

export const kepler3 = (axisM: Metres, totalMassKg: number): Seconds =>
  orbitalPeriodS(axisM, gravityM3KgS2 * totalMassKg);
