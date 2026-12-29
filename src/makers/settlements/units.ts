import { broken } from '../../core/result';
import { SECOND, YEAR_S, moment, type Moment } from '../../universe/clock';

export type { Moment };
export type Metres = number;
export type Kilometres = number;
export type SquareMetres = number;
export type Hectares = number;
export type Watts = number;
export type WattsPerSquareMetre = number;
export type Kelvin = number;
export type Years = number;
export type Radians = number;
export type Ratio = number;
export type PopulationCount = number;

export type LocalPoint2 = readonly [eastM: Metres, northM: Metres];
export type UnitDir3 = readonly [x: number, y: number, z: number];

// source: src/universe/clock.ts, Julian year of 31557600 s at 2^32 steps per second.
export const YEAR_TICKS: Moment = BigInt(YEAR_S) * SECOND;
export const METRES_PER_KM = 1000;
export const SQUARE_METRES_PER_HA = 10000;
export const ZERO_KELVIN_CELSIUS = 273.15;

export function metresToKm(distanceM: Metres): Kilometres {
  return distanceM / METRES_PER_KM;
}

export function kmToMetres(distanceKm: Kilometres): Metres {
  return distanceKm * METRES_PER_KM;
}

export function squareMetresToHectares(areaM2: SquareMetres): Hectares {
  return areaM2 / SQUARE_METRES_PER_HA;
}

export function hectaresToSquareMetres(areaHa: Hectares): SquareMetres {
  return areaHa * SQUARE_METRES_PER_HA;
}

export function kelvinToCelsius(temperatureK: Kelvin): number {
  return temperatureK - ZERO_KELVIN_CELSIUS;
}

export function celsiusToKelvin(temperatureC: number): Kelvin {
  return temperatureC + ZERO_KELVIN_CELSIUS;
}

export function yearsToMomentOffset(years: Years): Moment {
  if (!Number.isFinite(years)) broken(`years are a finite number, not ${years}`);
  const whole = Math.trunc(years);
  const fraction = years - whole;
  const fractionalTicks = BigInt(Math.round(fraction * YEAR_S)) * SECOND;
  return BigInt(whole) * YEAR_TICKS + fractionalTicks;
}

export function momentAtElapsedYears(originMoment: Moment, elapsedYears: Years): Moment {
  return moment(originMoment + yearsToMomentOffset(elapsedYears));
}

export function elapsedYearsBetween(currentMoment: Moment, originMoment: Moment): Years {
  const delta = currentMoment - originMoment;
  const wholeYears = delta / YEAR_TICKS;
  const remainderTicks = delta - wholeYears * YEAR_TICKS;
  const remainderYears = Number(remainderTicks) / Number(YEAR_TICKS);
  return Number(wholeYears) + remainderYears;
}

export function clampUnit(value: number): Ratio {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

export function smoothStep(edgeLow: number, edgeHigh: number, value: number): Ratio {
  const span = edgeHigh - edgeLow;
  if (span === 0) return value >= edgeHigh ? 1 : 0;
  const t = clampUnit((value - edgeLow) / span);
  return t * t * (3 - 2 * t);
}

export function distance2M(pointA: LocalPoint2, pointB: LocalPoint2): Metres {
  return Math.hypot(pointB[0] - pointA[0], pointB[1] - pointA[1]);
}

export function polygonAreaM2(ring: readonly LocalPoint2[]): SquareMetres {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) * 0.5;
}

export function polygonCentroid(ring: readonly LocalPoint2[]): LocalPoint2 {
  if (!ring.length) return [0, 0];
  let sumEast = 0;
  let sumNorth = 0;
  for (const point of ring) {
    sumEast += point[0];
    sumNorth += point[1];
  }
  return [sumEast / ring.length, sumNorth / ring.length];
}
