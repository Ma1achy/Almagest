import { cos, exp, sin } from '../../../core/math/det';
import { streamOf } from '../../../core/stream';

export type Vec2M = readonly [number, number];
export type Vec3M = readonly [number, number, number];

// source: 2 * pi and pi in IEEE 754 binary64
export const TAU_RAD = 6.283185307179586;
export const PI_RAD = 3.141592653589793;
export const HALF_PI_RAD = 1.5707963267948966;
export const ZERO_VEC3: Vec3M = [0, 0, 0];

export const clampScalar = (value: number, low: number, high: number): number =>
  value < low ? low : value > high ? high : value;

export const saturate = (value: number): number =>
  value <= 0 ? 0 : value >= 1 ? 1 : value;

export const mixScalar = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

// source: cubic Hermite smoothstep 3x^2 - 2x^3
export function smoothStep(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) return value >= edge1 ? 1 : 0;
  const x = saturate((value - edge0) / (edge1 - edge0));
  return x * x * (3 - 2 * x);
}

// source: Perlin quintic C2 interpolant 6x^5 - 15x^4 + 10x^3
export function easeQuintic(value: number): number {
  const x = saturate(value);
  return x * x * x * (10 + x * (-15 + 6 * x));
}

// source: derivative of 6x^5 - 15x^4 + 10x^3 -> 30 x^2 (1 - x)^2
export function easeQuinticSlope(value: number): number {
  if (value <= 0 || value >= 1) return 0;
  const oneMinus = 1 - value;
  return 30 * value * value * oneMinus * oneMinus;
}

export const hypot2 = (dx: number, dy: number): number => Math.sqrt(dx * dx + dy * dy);
export const hypot3 = (dx: number, dy: number, dz: number): number => Math.sqrt(dx * dx + dy * dy + dz * dz);

// source: double half-angle reduction tan(theta/2) = t / (1 + sqrt(1 + t^2)) into 11-term Gregory-Leibniz arctan series (error < 4e-18)
function atanUnitDet(ratio: number): number {
  const half1 = ratio / (1 + Math.sqrt(1 + ratio * ratio));
  const half2 = half1 / (1 + Math.sqrt(1 + half1 * half1));
  const sq = half2 * half2;
  let poly = 0;
  for (let term = 21; term >= 1; term -= 2) {
    poly = 1 / term - sq * poly;
  }
  return 4 * half2 * poly;
}

export function atan2Det(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const absX = Math.abs(x);
  const absY = Math.abs(y);
  const acute = absY > absX ? HALF_PI_RAD - atanUnitDet(absX / absY) : atanUnitDet(absY / absX);
  const obtuse = x < 0 ? PI_RAD - acute : acute;
  return y < 0 ? -obtuse : obtuse;
}

export function tanhDet(value: number): number {
  if (value > 20) return 1;
  if (value < -20) return -1;
  if (Math.abs(value) < 1e-5) return value * (1 - value * value / 3);
  const e2 = exp(2 * value);
  return (e2 - 1) / (e2 + 1);
}

export const addVec3 = (a: Vec3M, b: Vec3M, scaleB = 1): Vec3M => [
  a[0] + b[0] * scaleB,
  a[1] + b[1] * scaleB,
  a[2] + b[2] * scaleB,
];

export const subVec3 = (a: Vec3M, b: Vec3M): Vec3M => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export const scaleVec3 = (v: Vec3M, factor: number): Vec3M => [v[0] * factor, v[1] * factor, v[2] * factor];

export const dotVec3 = (a: Vec3M, b: Vec3M): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const flatVec3 = (v: Vec3M): Vec3M => [v[0], v[1], 0];

export const lengthVec3 = (v: Vec3M): number => hypot3(v[0], v[1], v[2]);

export function unitFlatVec3(v: Vec3M): Vec3M {
  const len = hypot2(v[0], v[1]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, 0] : [1, 0, 0];
}

export const mixVec3 = (a: Vec3M, b: Vec3M, share: number): Vec3M => [
  mixScalar(a[0], b[0], share),
  mixScalar(a[1], b[1], share),
  mixScalar(a[2], b[2], share),
];

export function turnFlatVec3(v: Vec3M, angleRad: number): Vec3M {
  const c = cos(angleRad);
  const s = sin(angleRad);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

export function perpendicularOff(v: Vec3M, axisUnit: Vec3M): Vec3M {
  const proj = dotVec3(v, axisUnit);
  return [v[0] - axisUnit[0] * proj, v[1] - axisUnit[1] * proj, v[2] - axisUnit[2] * proj];
}

// source: cubic Hermite spline H(s) on [0, 1] over interval dt
export function hermiteVec3(p0: Vec3M, v0: Vec3M, p1: Vec3M, v1: Vec3M, spanS: number, share: number): Vec3M {
  const s = saturate(share);
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = (s3 - 2 * s2 + s) * spanS;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = (s3 - s2) * spanS;
  return [
    h00 * p0[0] + h10 * v0[0] + h01 * p1[0] + h11 * v1[0],
    h00 * p0[1] + h10 * v0[1] + h01 * p1[1] + h11 * v1[1],
    h00 * p0[2] + h10 * v0[2] + h01 * p1[2] + h11 * v1[2],
  ];
}

export function hermiteVelocityVec3(p0: Vec3M, v0: Vec3M, p1: Vec3M, v1: Vec3M, spanS: number, share: number): Vec3M {
  const invSpan = spanS > 1e-9 ? 1 / spanS : 0;
  const s = saturate(share);
  const oneMinus = 1 - s;
  const dPos = -6 * s * oneMinus * invSpan;
  const dv0 = oneMinus * (1 - 3 * s);
  const dv1 = s * (3 * s - 2);
  return [
    (p0[0] - p1[0]) * dPos + v0[0] * dv0 + v1[0] * dv1,
    (p0[1] - p1[1]) * dPos + v0[1] * dv0 + v1[1] * dv1,
    (p0[2] - p1[2]) * dPos + v0[2] * dv0 + v1[2] * dv1,
  ];
}

// source: 3-harmonic incommensurate band-limited wave (frequencies 1, sqrt(2), (1+sqrt(5))/2) from rosse-motion m.rs
const INCOMMENSURATE_RATES = [1.0, 1.4142135623730951, 1.618033988749895] as const;
const INCOMMENSURATE_WEIGHTS = [0.52, 0.31, 0.17] as const;

export function wanderWave(timeS: number, seedWord: number): number {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const phase = (streamOf(seedWord >>> 0, 0x77616e64, k) >>> 0) / 4294967296;
    sum += INCOMMENSURATE_WEIGHTS[k]! * sin(TAU_RAD * (timeS * 0.15 * INCOMMENSURATE_RATES[k]! + phase));
  }
  return sum;
}

// source: integral of smoothstep speed ramp 3u^2 - 2u^3 -> u^3 - 0.5 u^4 over ramp r <= 2.5 s (OLD-exact-minds ground.rs)
export function travelDurationS(lengthM: number, cruiseSpeedMps: number): number {
  if (lengthM <= 0 || cruiseSpeedMps <= 0) return 0;
  const rampS = Math.min(2.5, lengthM / cruiseSpeedMps);
  return lengthM / cruiseSpeedMps + rampS;
}

export function goneDistanceM(elapsedS: number, lengthM: number, cruiseSpeedMps: number): number {
  if (lengthM <= 0 || cruiseSpeedMps <= 0 || elapsedS <= 0) return 0;
  const rampS = Math.min(2.5, lengthM / cruiseSpeedMps);
  const wholeS = lengthM / cruiseSpeedMps + rampS;
  if (elapsedS >= wholeS) return lengthM;
  const rampIntegral = (u: number) => {
    const x = saturate(u);
    return x * x * x - 0.5 * x * x * x * x;
  };
  const tailS = elapsedS - (wholeS - rampS);
  const accelPart = rampS * rampIntegral(elapsedS / rampS) + Math.max(0, elapsedS - rampS);
  const brakePart = Math.max(0, tailS) - rampS * rampIntegral(tailS / rampS);
  return cruiseSpeedMps * (accelPart - brakePart);
}

export function goneSpeedMps(elapsedS: number, lengthM: number, cruiseSpeedMps: number): number {
  if (lengthM <= 0 || cruiseSpeedMps <= 0 || elapsedS <= 0) return 0;
  const rampS = Math.min(2.5, lengthM / cruiseSpeedMps);
  const wholeS = lengthM / cruiseSpeedMps + rampS;
  if (elapsedS >= wholeS) return 0;
  const up = smoothStep(0, rampS, elapsedS);
  const down = smoothStep(wholeS - rampS, wholeS, elapsedS);
  return cruiseSpeedMps * Math.max(0, up - down);
}
