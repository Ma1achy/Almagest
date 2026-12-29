import { whole } from '../../math/det';
import { solarTemperatureK, stefanWm2K4 } from '../constants';

// source: Eddington luminosity for ionised hydrogen per solar mass, universe/systems/stars/hole.ts LIMIT_W.
export const EDDINGTON_W_PER_MSUN = 1.257e31;

// source: Stefan–Boltzmann L = 4πσR²T⁴. Stellar tracks use ratios to a 5772 K solar photosphere (IAU B3).
function sphericalPower(radius: number, temperature: number, coefficient: number): number {
  return coefficient * radius * radius * whole(temperature, 4);
}

export const luminosityW = (radiusM: number, temperatureK: number): number =>
  sphericalPower(radiusM, temperatureK, 4 * Math.PI * stefanWm2K4);

export const luminositySunsFromRT = (radiusSuns: number, temperatureK: number): number =>
  sphericalPower(radiusSuns, temperatureK / solarTemperatureK, 1);

export function temperatureKFromLR(luminositySuns: number, radiusSuns: number): number {
  if (luminositySuns <= 0 || radiusSuns <= 0) return 0;
  return solarTemperatureK * Math.sqrt(Math.sqrt(luminositySuns / (radiusSuns * radiusSuns)));
}

export function radiusSunsFromLT(luminositySuns: number, temperatureK: number): number {
  if (luminositySuns <= 0 || temperatureK <= 0) return 0;
  return Math.sqrt(luminositySuns) * whole(solarTemperatureK / temperatureK, 2);
}

// source: inverse square dilution of isotropic radiation in vacuum.
export const irradianceWm2 = (powerW: number, distanceM: number): number =>
  powerW / (4 * Math.PI * distanceM * distanceM);

export const radiusMFromPower = (powerW: number, temperatureK: number): number =>
  Math.sqrt(powerW / luminosityW(1, temperatureK));

// source: Stefan–Boltzmann radiant exitance M = εσT⁴.
export const exitanceWm2 = (temperatureK: number, emissivity = 1): number =>
  emissivity * stefanWm2K4 * whole(temperatureK, 4);

export const temperatureKFromFlux = (fluxWm2: number, emissivity = 1): number =>
  Math.sqrt(Math.sqrt(fluxWm2 / (emissivity * stefanWm2K4)));

export const temperatureKFromPower = (powerW: number, radiusM: number): number =>
  temperatureKFromFlux(irradianceWm2(powerW, radiusM));

export const starIrradianceWm2 = (radiusM: number, temperatureK: number, distanceM: number): number =>
  irradianceWm2(luminosityW(radiusM, temperatureK), distanceM);
