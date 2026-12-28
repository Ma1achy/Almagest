import { SECOND, YEAR_S, moment, type Moment } from '../../../universe/time/clock';

export type Metres = number;
export type SquareMetres = number;
export type CubicMetres = number;
export type Kilograms = number;
export type Seconds = number;
export type Years = number;
export type Watts = number;
export type Kelvin = number;
export type Pascals = number;
export type Newtons = number;
export type MetersPerSecond = number;
export type Radians = number;
export type RadiansPerSecond = number;
export type Ratio = number;

// source: CODATA 2018 / SI exact definitions, matching src/universe/systems/record.ts and src/makers/built/craft/budget.ts
export const GRAVITATIONAL_CONSTANT = 6.6743e-11;
// source: CODATA 2018 Stefan-Boltzmann constant W m^-2 K^-4
export const STEFAN_BOLTZMANN = 5.670374419e-8;
// source: SI exact speed of light in vacuum m s^-1
export const LIGHT_SPEED_MS = 299792458;
// source: CGPM 1901 standard acceleration of gravity m s^-2
export const STANDARD_GRAVITY_MS2 = 9.80665;
// source: SI exact Boltzmann constant J K^-1 and unified atomic mass unit kg
export const BOLTZMANN_JK = 1.380649e-23;
export const ATOMIC_MASS_KG = 1.6605390666e-27;
// source: IAU 2012 exact astronomical unit m and nominal solar luminosity W
export const ASTRONOMICAL_UNIT_M: Metres = 149597870700;
export const SOLAR_LUMINOSITY_W: Watts = 3.828e26;
export const FULL_TURN_RAD: Radians = 2 * Math.PI;
// source: src/makers/built/craft/budget.ts radiator gray-body emissivity
export const RADIATOR_EMISSIVITY: Ratio = 0.9;

const TICKS_PER_YEAR: bigint = BigInt(YEAR_S) * SECOND;

export const yearsToSeconds = (years: Years): Seconds => years * YEAR_S;

export function clampRatio(value: number): Ratio {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function clampRange(value: number, least: number, most: number): number {
  if (value < least) return least;
  if (value > most) return most;
  return value;
}

export function elapsedYearsBetweenMoments(fromMoment: Moment, toMoment: Moment): Years {
  const deltaTicks = toMoment - fromMoment;
  const wholeYears = deltaTicks / TICKS_PER_YEAR;
  const remainderTicks = deltaTicks - wholeYears * TICKS_PER_YEAR;
  return Number(wholeYears) + Number(remainderTicks) / Number(TICKS_PER_YEAR);
}

export function momentAfterYears(originMoment: Moment, offsetYears: Years): Moment {
  const wholeYears = Math.trunc(offsetYears);
  const fractionalYears = offsetYears - wholeYears;
  const fractionalTicks = BigInt(Math.round(fractionalYears * Number(TICKS_PER_YEAR)));
  return moment(originMoment + BigInt(wholeYears) * TICKS_PER_YEAR + fractionalTicks);
}

// source: Sagan 1973 continuous Kardashev index K = (log10(P / W) - 6) / 10, matching CIVILISATION.md section 3
export function wattsToKardashev(powerW: Watts): number {
  return powerW > 1 ? (Math.log10(powerW) - 6) / 10 : 0;
}
