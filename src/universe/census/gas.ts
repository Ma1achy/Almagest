import * as det from '../../core/math/det';
import { normal, type Name } from './chance';

export const coldGasShare = (starsSolar: number, gasSolar: number) => gasSolar / (gasSolar + starsSolar);

const notAfterToday = (z: number) => z < -1e-9 ? 0 : z;

// source: Tacconi et al. (2018), shorter depletion time in dwarfs from xCOLD GASS.
export function h2DepleteGyr(logM: number, z: number, offset: number, gas = 1) {
  return gas * det.exp(Math.LN10 * (0.09 - 0.44 * offset + 0.2 * (Math.max(8.5, logM) - 10.5)) - 0.62 * det.log(1 + Math.min(notAfterToday(z), 6)));
}

// source: xGASS median atomic gas to stars today, extrapolated below 10^9 solar masses.
export function coldGas(name: Name, starsSolar: number, rateSolarPerYear: number, logM: number, z: number, offset: number, spin: number, gas = 1) {
  const atomic = logM < 9 ? -0.09 - 0.35 * (Math.max(6.5, logM) - 9) : -0.09 - 0.62 * (logM - 9);
  const hi = starsSolar * det.pow10(atomic + 0.45 * Math.max(-2.2, Math.min(0.8, offset)) + 0.35 * spin + 0.35 * normal(name, 9)) * det.pow(1 + Math.min(notAfterToday(z), 4), 1.1) * gas;
  const h2 = rateSolarPerYear * h2DepleteGyr(logM, z, Math.max(-1.6, offset), gas) * 1e9 * det.pow10(0.2 * normal(name, 29));
  return { hi, h2 };
}
