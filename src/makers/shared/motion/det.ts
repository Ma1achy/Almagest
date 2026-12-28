import { stream } from '../../../core/stream';
import { steps, window, words, type Moment } from '../../../universe/time/clock';
import { cos as dcos, exp as dexp, log as dlog, pow as dpow, sin as dsin } from '../../../core/math/det';

export { dcos, dexp, dlog, dpow, dsin };
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALF_PI = 1.5707963267948966;

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

// source: OLD-exact-minds det.rs — half-angle reduction three times then 9-term odd Taylor series (< 5e-15 rad).
export function datan(x: number): number {
  const a = Math.abs(x);
  const over = a > 1;
  let y = over ? 1 / a : a;
  for (let i = 0; i < 3; i++) y = y / (1 + Math.sqrt(1 + y * y));
  const z = y * y;
  let p = 1 / 17;
  for (let k = 15; k >= 1; k -= 2) p = ((((k - 1) >> 1) & 1) ? -1 / k : 1 / k) + p * z;
  const r = over ? HALF_PI - 8 * y * p : 8 * y * p;
  return x < 0 ? -r : r;
}

export function datan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  if (Math.abs(x) >= Math.abs(y)) {
    const r = datan(y / x);
    return x > 0 ? r : y >= 0 ? r + PI : r - PI;
  }
  const r = datan(x / y);
  return y > 0 ? HALF_PI - r : -HALF_PI - r;
}

export function dasin(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  return datan2(c, Math.sqrt(Math.max(0, 1 - c * c)));
}

export function dacos(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  return datan2(Math.sqrt(Math.max(0, 1 - c * c)), c);
}

export function dtanh(x: number): number {
  if (Math.abs(x) < 1e-3) {
    const z = x * x;
    return x * (1 - z / 3 + (2 * z * z) / 15);
  }
  const a = Math.min(350, Math.abs(x));
  const e = dexp(-2 * a);
  const r = (1 - e) / (1 + e);
  return x < 0 ? -r : r;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const frac = (x: number): number => x - Math.floor(x);
export const wrapRad = (a: number): number => a - TAU * Math.floor((a + PI) / TAU);

export function smoothStep(lo: number, hi: number, x: number): number {
  const t = clamp((x - lo) / Math.max(hi - lo, 1e-12), 0, 1);
  return t * t * (3 - 2 * t);
}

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

export const vAdd = (a: Vec3, b: Vec3, k = 1): [number, number, number] => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const vSub = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vScale = (a: Vec3, k: number): [number, number, number] => [a[0] * k, a[1] * k, a[2] * k];
export const vDot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vCross = (a: Vec3, b: Vec3): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const vLen = (a: Vec3): number => Math.sqrt(vDot(a, a));
export function vUnit(a: Vec3, fallback: Vec3 = [1, 0, 0]): [number, number, number] {
  const l = vLen(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [fallback[0], fallback[1], fallback[2]];
}

export function qMul(a: Quat, b: Quat): [number, number, number, number] {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

export const qConj = (q: Quat): [number, number, number, number] => [-q[0], -q[1], -q[2], q[3]];

export function qUnit(q: Quat): [number, number, number, number] {
  const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  return l > 1e-12 ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [0, 0, 0, 1];
}

export function qTurn(v: Vec3, q: Quat): [number, number, number] {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]);
  const ty = 2 * (q[2] * v[0] - q[0] * v[2]);
  const tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [
    v[0] + q[3] * tx + (q[1] * tz - q[2] * ty),
    v[1] + q[3] * ty + (q[2] * tx - q[0] * tz),
    v[2] + q[3] * tz + (q[0] * ty - q[1] * tx),
  ];
}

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

export function qSlerp(a0: Quat, b0: Quat, t: number): [number, number, number, number] {
  const u = clamp(t, 0, 1);
  let bx = b0[0], by = b0[1], bz = b0[2], bw = b0[3];
  let dot = a0[0] * bx + a0[1] * by + a0[2] * bz + a0[3] * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (dot > 0.9995) {
    return qUnit([mix(a0[0], bx, u), mix(a0[1], by, u), mix(a0[2], bz, u), mix(a0[3], bw, u)]);
  }
  const theta = dacos(dot);
  const sinTheta = dsin(theta);
  const wa = dsin((1 - u) * theta) / sinTheta;
  const wb = dsin(u * theta) / sinTheta;
  return [a0[0] * wa + bx * wb, a0[1] * wa + by * wb, a0[2] * wa + bz * wb, a0[3] * wa + bw * wb];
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
