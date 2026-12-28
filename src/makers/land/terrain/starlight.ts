import { radiationUmK } from '../../../core/physics/light/planck';
import { solarTemperatureK } from '../../../core/physics/constants';

// source: rock-look and country sky records, Wien ratio at 550 nm with the slope in whole µm K.
const slopeUmK = Math.round(radiationUmK);
export function skyWeight(um: number, temperatureK: number): number {
  const contrast = 1 / temperatureK - 1 / solarTemperatureK;
  return Math.exp(slopeUmK / .55 * contrast) * Math.exp(-slopeUmK / um * contrast);
}
