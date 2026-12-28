export { vDot, vCross, vLen };
export { add as vAdd, sub as vSub, scale as vScale } from '../../../core/math/vec';
export { smoothstep01 as smoothStep } from '../../../core/math/smooth';
import { stream } from '../../../core/stream';
import { steps, window, words, type Moment } from '../../../universe/time/clock';
import { acos as dacos, asin as dasin, qmul as qMul, qunit as qUnit, rotate, unitOr, dot as vDot, cross as vCross, len as vLen } from '../../../core/math/vec';
import { atan2 as datan2, cos as dcos, exp as dexp, log as dlog, pow as dpow, sin as dsin } from '../../../core/math/det';

export { dcos, dexp, dlog, dpow, dsin };
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export { datan2, dasin };
export { atan as datan, tanh as dtanh } from '../../../core/math/det';
export { dacos };

export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const frac = (x: number): number => x - Math.floor(x);
export const wrapRad = (a: number): number => a - TAU * Math.floor((a + PI) / TAU);


export function ease5(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
}

export function ease5Rate(x: number): number {
  const t = clamp(x, 0, 1);
  return 30 * t * t * (1 - t) * (1 - t);
}

export function hermiteScalar(a: number, va: number, b: number, vb: number, spanS: number, s: number): number {
  const s2 = s * s, s3 = s2 * s;
  return a * (2 * s3 - 3 * s2 + 1) + va * (spanS * (s3 - 2 * s2 + s)) + b * (3 * s2 - 2 * s3) + vb * (spanS * (s3 - s2));
}

export function hermiteVec3(a: Vec3, va: Vec3, b: Vec3, vb: Vec3, spanS: number, s: number): [number, number, number] {
  return [
    hermiteScalar(a[0], va[0], b[0], vb[0], spanS, s),
    hermiteScalar(a[1], va[1], b[1], vb[1], spanS, s),
    hermiteScalar(a[2], va[2], b[2], vb[2], spanS, s),
  ];
}

export function vUnit(a: Vec3, fallback: Vec3 = [1, 0, 0]): [number, number, number] {
  return unitOr(a, fallback, 1e-12);
}

export { qMul, qUnit };
export { qinv as qConj, clampedSlerp as qSlerp } from '../../../core/math/vec';
export const qTurn = (v: Vec3, q: Quat) => rotate(q, v);

export function qAxisAngle(axis: Vec3, angleRad: number): [number, number, number, number] {
  const l = vLen(axis);
  if (l < 1e-12 || Math.abs(angleRad) < 1e-15) return [0, 0, 0, 1];
  const half = 0.5 * angleRad;
  const s = dsin(half) / l;
  return [axis[0] * s, axis[1] * s, axis[2] * s, dcos(half)];
}

export function qEulerZyx(yawZRad: number, pitchYRad: number, rollXRad: number): [number, number, number, number] {
  return qMul(qAxisAngle([0, 0, 1], yawZRad), qMul(qAxisAngle([0, 1, 0], pitchYRad), qAxisAngle([1, 0, 0], rollXRad)));
}

export function qToEulerZyx(q0: Quat): [rollXRad: number, pitchYRad: number, yawZRad: number] {
  const q = qUnit(q0);
  const sinrCosp = 2 * (q[3] * q[0] + q[1] * q[2]);
  const cosrCosp = 1 - 2 * (q[0] * q[0] + q[1] * q[1]);
  const rollX = datan2(sinrCosp, cosrCosp);
  const sinp = 2 * (q[3] * q[1] - q[2] * q[0]);
  const pitchY = dasin(clamp(sinp, -1, 1));
  const sinyCosp = 2 * (q[3] * q[2] + q[0] * q[1]);
  const cosyCosp = 1 - 2 * (q[1] * q[1] + q[2] * q[2]);
  const yawZ = datan2(sinyCosp, cosyCosp);
  return [rollX, pitchY, yawZ];
}

export function qArc(fromDir: Vec3, toDir: Vec3): [number, number, number, number] {
  const a = vUnit(fromDir), b = vUnit(toDir);
  const cr = vCross(a, b);
  const s = vLen(cr), d = vDot(a, b);
  if (s < 1e-9) {
    if (d >= 0) return [0, 0, 0, 1];
    const ortho = Math.abs(a[0]) < 0.9 ? vCross(a, [1, 0, 0]) : vCross(a, [0, 1, 0]);
    return qAxisAngle(ortho, PI);
  }
  return qAxisAngle(cr, datan2(s, d));
}

export function chance01(seed: number, channel: string, index: number, highWord = 0): number {
  const lo = stream(seed, channel, index | 0);
  const mixed = highWord ? stream(lo, channel, highWord | 0) : lo;
  return mixed / 4294967296;
}

// source: OLD-exact-minds m.rs wander — C2 zero-crossing gradient noise on [-1, 1].
export function wander1(x: number, seed: number, channel: string): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = 2 * chance01(seed, channel, i) - 1;
  const b = 2 * chance01(seed, channel, i + 1) - 1;
  const e = ease5(f);
  return (a * f * (1 - e) + b * (f - 1) * e) * 2.2;
}

export function wanderAt(t: Moment, cellS: number, seed: number, channel: string): number {
  const { number, share } = window(t, steps(cellS));
  const pull = (cell: bigint) => 2 * chance01(seed, channel, ...words(cell)) - 1;
  const e = ease5(share);
  return (pull(number) * share * (1 - e) + pull(number + 1n) * (share - 1) * e) * 2.2;
}
