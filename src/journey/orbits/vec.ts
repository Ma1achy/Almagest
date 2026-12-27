// Small vectors and turns in doubles, from + - * / and square root and det.ts alone, so a journey has the same bits on every machine.
import { cos, exp, log, sin } from '../../universe/det';

export type V3 = [number, number, number];
/** A turn as x, y, z, w: takes the ship's axes (x right, y up, -z ahead) to the frame's. */
export type Quat = [number, number, number, number];
export const PI = 3.141592653589793, TAU = 6.283185307179586;

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.sqrt(dot(a, a));
export const unit = (a: V3): V3 => { const l = len(a); return l > 0 ? scale(a, 1 / l) : [0, 0, 0]; };
export const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Some unit vector across a: the same one every time. */
export const across = (a: V3): V3 => unit(cross(a, Math.abs(a[2]) < 0.9 * len(a) ? [0, 0, 1] : [1, 0, 0]));
export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;

/** Angle of a slope in -pi/2 to pi/2: halved twice, then a series. Error under 1e-15. */
export function atan(x: number): number {
  if (x < 0) return -atan(-x);
  if (x === Infinity) return PI / 2;
  if (x > 1) return PI / 2 - atan(1 / x);
  const h = (y: number) => y / (1 + Math.sqrt(1 + y * y)), y = h(h(x)), z = y * y;
  let s = 0;
  for (let i = 21; i > 0; i -= 2) s = 1 / i - z * s;
  return 4 * y * s;
}
export function atan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  if (Math.abs(y) > Math.abs(x)) return (y > 0 ? PI / 2 : -PI / 2) - atan(x / y);
  return x > 0 ? atan(y / x) : (y >= 0 ? PI : -PI) + atan(y / x);
}
export const asin = (x: number) => { const s = clamp(x, -1, 1); return atan2(s, Math.sqrt((1 - s) * (1 + s))); };
export const acos = (x: number) => { const c = clamp(x, -1, 1); return atan2(Math.sqrt((1 - c) * (1 + c)), c); };
/** Angle between two directions, good near 0 and pi. */
export const angle = (a: V3, b: V3) => atan2(len(cross(a, b)), dot(a, b));
export const asinh = (x: number): number => x < 0 ? -asinh(-x) : x < 1e-4 ? x - x * x * x / 6 : log(x + Math.sqrt(1 + x * x));
export const sinh = (x: number) => Math.abs(x) < 0.1 ? x * (1 + x * x / 6 * (1 + x * x / 20 * (1 + x * x / 42 * (1 + x * x / 72)))) : (exp(x) - exp(-x)) / 2;
export const cosh = (x: number) => (exp(x) + exp(-x)) / 2;

/** v turned by w radians about the unit vector n. */
export function spin(v: V3, n: V3, w: number): V3 {
  const c = cos(w), s = sin(w), d = dot(n, v) * (1 - c), x = cross(n, v);
  return [v[0] * c + x[0] * s + n[0] * d, v[1] * c + x[1] * s + n[1] * d, v[2] * c + x[2] * s + n[2] * d];
}

export const qmul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export const qdot = (a: Quat, b: Quat) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export const qunit = (q: Quat): Quat => { const k = 1 / Math.sqrt(qdot(q, q)); return [q[0] * k, q[1] * k, q[2] * k, q[3] * k]; };
export function rotate(q: Quat, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]], t = scale(cross(u, v), 2);
  return add(add(v, t, q[3]), cross(u, t));
}
/** Angle between two attitudes. */
export const qangle = (a: Quat, b: Quat) => { const d = qmul(qinv(a), b); return 2 * atan2(Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), Math.abs(d[3])); };
/** Part of the way from a to b, the short way round. */
export function slerp(a: Quat, b: Quat, k: number): Quat {
  let d = qdot(a, b); const s = d < 0 ? -1 : 1; d *= s;
  if (d > 0.9999995) return qunit([0, 1, 2, 3].map(i => a[i]! + (s * b[i]! - a[i]!) * k) as Quat);
  const w = acos(d), n = sin(w), p = sin((1 - k) * w) / n, q = s * sin(k * w) / n;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q];
}
/** Attitude that looks along `ahead` with its top towards `up`. */
export function facing(ahead: V3, up: V3): Quat {
  const z = scale(unit(ahead), -1); let x = cross(up, z);
  if (len(x) < 1e-9 * len(up)) x = across(z);
  x = unit(x); const y = cross(z, x), t = x[0] + y[1] + z[2];
  if (t > 0) { const s = 2 * Math.sqrt(1 + t); return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]); return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
/** 0 to 1 with rest at both ends: speed and its change are 0 there. */
export const ease = (x: number) => { const k = clamp(x, 0, 1); return k * k * k * (10 + k * (6 * k - 15)); };
