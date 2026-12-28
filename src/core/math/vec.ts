import { acos as arccos, asin as arcsin, atan2, cos, hypot, sin } from './det';

export type Vector3 = [number, number, number];
export type Quat = [number, number, number, number];
export const PI = 3.141592653589793, TAU = 6.283185307179586;

export const add = (a: Readonly<Vector3>, b: Readonly<Vector3>, k = 1): Vector3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vector3, k: number): Vector3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Readonly<Vector3>, b: Readonly<Vector3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Readonly<Vector3>, b: Readonly<Vector3>): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: Readonly<Vector3>) => Math.sqrt(dot(a, a));
export function unit(a: Readonly<Vector3>, magnitude = hypot(...a)): Vector3 {
  return magnitude === 0 ? [0, 0, 0] : [a[0] / magnitude, a[1] / magnitude, a[2] / magnitude];
}
export const mix = (a: Vector3, b: Vector3, k: number): Vector3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const across = (a: Vector3): Vector3 => unit(cross(a, Math.abs(a[2]) < 0.9 * len(a) ? [0, 0, 1] : [1, 0, 0]));
export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;

export const asin = (x: number) => arcsin(clamp(x, -1, 1));
export const acos = (x: number) => arccos(clamp(x, -1, 1));
export const angle = (a: Vector3, b: Vector3) => atan2(len(cross(a, b)), dot(a, b));

export function spin(v: Vector3, n: Vector3, angleRad: number): Vector3 {
  const c = cos(angleRad), s = sin(angleRad), d = dot(n, v) * (1 - c), x = cross(n, v);
  return [v[0] * c + x[0] * s + n[0] * d, v[1] * c + x[1] * s + n[1] * d, v[2] * c + x[2] * s + n[2] * d];
}

export const qmul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export const qdot = (a: Quat, b: Quat) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export const qunit = (q: Quat): Quat => { const k = 1 / Math.sqrt(qdot(q, q)); return [q[0] * k, q[1] * k, q[2] * k, q[3] * k]; };
export function rotate(q: Quat, v: Vector3): Vector3 {
  const u: Vector3 = [q[0], q[1], q[2]], t = scale(cross(u, v), 2);
  return add(add(v, t, q[3]), cross(u, t));
}
export const qangle = (a: Quat, b: Quat) => { const d = qmul(qinv(a), b); return 2 * atan2(Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), Math.abs(d[3])); };
export function slerp(a: Quat, b: Quat, k: number): Quat {
  let d = qdot(a, b); const s = d < 0 ? -1 : 1; d *= s;
  if (d > 0.9999995) return qunit([0, 1, 2, 3].map(i => a[i]! + (s * b[i]! - a[i]!) * k) as Quat);
  const w = acos(d), n = sin(w), p = sin((1 - k) * w) / n, q = s * sin(k * w) / n;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q];
}
export function facing(ahead: Vector3, up: Vector3): Quat {
  const z = scale(unit(ahead), -1); let x = cross(up, z);
  if (len(x) < 1e-9 * len(up)) x = across(z);
  x = unit(x); const y = cross(z, x), t = x[0] + y[1] + z[2];
  if (t > 0) { const s = 2 * Math.sqrt(1 + t); return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]); return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
export const ease = (x: number) => { const k = clamp(x, 0, 1); return k * k * k * (10 + k * (6 * k - 15)); };
