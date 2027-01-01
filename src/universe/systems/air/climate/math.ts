import { eastOf as groundEast } from '../../../../core/physics/frames/stand';
import { broken } from '../../../../core/result';
import { finite3 } from '../../../../core/math/geometry/finite3';
import { unit, magnitude, cross } from '../../../../core/math/vec';
export { dot as dot3, len as len3 } from '../../../../core/math/vec';
import { smoothstep01 as smooth } from '../../../../core/math/smooth';
export { smooth };
import { standardPressurePa as EARTH_PRESSURE_PA, stefanWm2K4 } from '../../../../core/physics/constants';
import { exp, log, positivePower as pow } from '../../../../core/math/det';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

export { exp, log, pow };
export { atan, atan2, cos, sin, tan } from '../../../../core/math/det';
export { asin } from '../../../../core/math/vec';

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALF_PI = 1.5707963267948966;
export const QUARTER_PI = 0.7853981633974483;
// source: Stefan-Boltzmann constant, CODATA 2018 (W m^-2 K^-4)
export const STEFAN_WM2K4 = stefanWm2K4;
// source: Julian year, 365.25 * 86400 s
export const EARTH_YEAR_S = 31557600;
export const EARTH_DAY_S = 86400;
// source: Earth sidereal angular velocity, rad/s
export { earthSpinRadS as EARTH_OMEGA_RADS } from '../../../../core/physics/matter/circulation';
export { EARTH_PRESSURE_PA };
// source: Earth standard gravity, m/s^2
export const EARTH_GRAVITY_MS2 = 9.81;
// source: Earth dry air specific heat at constant pressure, J/(kg K)
export const EARTH_CP_JKGK = 1004.6;
// source: Earth dry air specific gas constant, J/(kg K)
export const EARTH_RGAS_JKGK = 287.0;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function sat(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}


export function cross3(a: readonly number[], b: readonly number[]): Vector3 {
  if (!finite3(a) || !finite3(b)) broken('Climate directions must contain three finite components');
  return cross(a, b);
}

export function unit3(a: readonly number[]): Vector3 {
  if (!finite3(a)) broken('Climate directions must contain three finite components');
  return unit(a, Math.max(magnitude(a), 1e-20));
}

export function eastOf(d: readonly number[]): Vector3 {
  if (!finite3(d)) broken('Climate directions must contain three finite components');
  return groundEast(d);
}

export { saturatedWaterKgM3 as qsatKgM3 } from '../../../../core/physics/matter/vapour';

// source: soft positive-degree-day integral E[max(T, 0)] for normal weather spread s (photoreal/tools/objects/planet-climate/src/climate.rs)
export function aboveZero(deltaK: number, spreadK: number): number {
  const k = spreadK * 0.56;
  const x = deltaK / k;
  if (x > 30) return deltaK;
  if (x < -30) return 0;
  return k * log(1 + exp(x));
}

// source: smooth share of weather below threshold for spread s (photoreal/tools/objects/planet-climate/src/climate.rs)
export function shareBelow(deltaK: number, spreadK: number): number {
  const x = clamp(deltaK / (spreadK * 0.56), -30, 30);
  return 1 / (1 + exp(x));
}

// source: the integral of 1 / (1 + e^x) is x - ln(1 + e^x)
export function meanShareBelow(fromK: number, toK: number, spreadK: number): number {
  const width = spreadK * 0.56;
  if (Math.abs(toK - fromK) < 1e-3) return shareBelow(fromK, spreadK);
  const area = (deltaK: number) => { const x = clamp(deltaK / width, -30, 30); return x - log(1 + exp(x)) + (deltaK / width < -30 ? deltaK / width + 30 : 0); };
  return width * (area(toK) - area(fromK)) / (toK - fromK);
}

// source: Shields et al. 2013 snow/ice albedo dependence on stellar spectrum (F to M stars)
export function snowAlbedo(red: number): number {
  return mix(0.68, 0.40, sat(red));
}

// source: Shields et al. 2013 sea/glacier ice albedo dependence on stellar spectrum
export function iceAlbedo(red: number): number {
  return mix(0.52, 0.28, sat(red));
}

export function pressureOpticalScale(pressurePa: number): number {
  if (pressurePa <= 0) return 0;
  const ratio = pressurePa / EARTH_PRESSURE_PA;
  if (ratio <= 1) return pow(ratio, 0.45);
  return Math.min(pow(ratio, 0.45), 6);
}
