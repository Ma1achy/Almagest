import { cos, log, sin } from '../../../../core/math/det';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

export { cos, log, sin };

const POW2 = new Float64Array(256);
for (let i = 0; i < 256; i++) POW2[i] = 2 ** (i - 128);

// source: deterministic range-reduced Taylor exp using only IEEE-754 + - * / (photoreal/tools/objects/planet-climate/src/m.rs)
export function exp(x: number): number {
  const xc = x < -87 ? -87 : x > 87 ? 87 : x;
  const n = Math.round(xc * 1.4426950408889634);
  const r = (xc - n * 0.6931471803691238) - n * 1.9082149292705877e-10;
  const p = 1 + r * (1 + r * (0.5 + r * (0.16666666666666666 + r * (0.041666666666666664 + r * (0.008333333333333333 + r * 0.001388888888888889)))));
  return p * POW2[n + 128]!;
}

export function pow(x: number, y: number): number {
  return x <= 0 ? 0 : exp(y * log(x));
}

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALF_PI = 1.5707963267948966;
export const QUARTER_PI = 0.7853981633974483;
// source: Stefan-Boltzmann constant, CODATA 2018 (W m^-2 K^-4)
export const STEFAN_WM2K4 = 5.670374419e-8;
// source: Julian year, 365.25 * 86400 s
export const EARTH_YEAR_S = 31557600;
export const EARTH_DAY_S = 86400;
// source: Earth sidereal angular velocity, rad/s
export const EARTH_OMEGA_RADS = 7.292115e-5;
// source: Earth standard sea-level pressure, Pa
export const EARTH_PRESSURE_PA = 101325;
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

export function smooth(a: number, b: number, x: number): number {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function tan(x: number): number {
  return sin(x) / cos(x);
}

// source: two half-angle reductions followed by Taylor series of atan (photoreal/tools/objects/planet-climate/src/grid.rs)
export function atan(x: number): number {
  const y1 = x / (1 + Math.sqrt(1 + x * x));
  const y = y1 / (1 + Math.sqrt(1 + y1 * y1));
  const z = y * y;
  return 4 * y * (1 - z * (1 / 3 - z * (0.2 - z * (1 / 7 - z * (1 / 9 - z / 11)))));
}

export function asin(x: number): number {
  const xc = clamp(x, -1, 1);
  const c = Math.sqrt(Math.max(0, 1 - xc * xc));
  const ax = Math.abs(xc);
  if (ax <= c) return atan(xc / Math.max(c, 1e-12));
  const a = HALF_PI - atan(c / ax);
  return xc < 0 ? -a : a;
}

export function atan2(y: number, x: number): number {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax >= ay) {
    const a = atan(y / (x === 0 ? 1e-20 : x));
    if (x >= 0) return a;
    return y >= 0 ? a + PI : a - PI;
  }
  const a = atan(x / y);
  return y > 0 ? HALF_PI - a : -HALF_PI - a;
}

export function dot3(a: readonly number[], b: readonly number[]): number {
  return a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
}

export function cross3(a: readonly number[], b: readonly number[]): Vector3 {
  return [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
}

export function len3(a: readonly number[]): number {
  return Math.sqrt(a[0]! * a[0]! + a[1]! * a[1]! + a[2]! * a[2]!);
}

export function unit3(a: readonly number[]): Vector3 {
  const l = Math.max(len3(a), 1e-20);
  return [a[0]! / l, a[1]! / l, a[2]! / l];
}

export function eastOf(d: readonly number[]): Vector3 {
  const r = Math.sqrt(d[0]! * d[0]! + d[1]! * d[1]!);
  return r < 1e-6 ? [0, 1, 0] : [-d[1]! / r, d[0]! / r, 0];
}

// source: WMO Magnus saturation vapour pressure over water, converted to density kg/m^3 via R_v = 461.5 J/(kg K)
export function qsatKgM3(kelvin: number): number {
  const c = clamp(kelvin - 273.15, -90, 90);
  return 611.2 * exp(17.62 * c / (243.12 + c)) / (461.5 * Math.max(kelvin, 120));
}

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
