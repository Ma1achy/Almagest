import { acos as arccos, asin as arcsin, atan2, cos, hypot, sin } from './det';

export type Vector3 = [number, number, number];
export type Quat = [number, number, number, number];
export const PI = 3.141592653589793, TAU = 6.283185307179586;

export const add = (a: Readonly<Vector3>, b: Readonly<Vector3>, k = 1): Vector3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a: Readonly<Vector3>, b: Readonly<Vector3>): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Readonly<Vector3>, k: number): Vector3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Readonly<Vector3>, b: Readonly<Vector3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Readonly<Vector3>, b: Readonly<Vector3>): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function len(a: Readonly<Vector3>) {
  const squared = dot(a, a);
  return squared === 0 || squared === Infinity ? magnitude(a) : Math.sqrt(squared);
}
export function unit(a: Readonly<Vector3>, length = magnitude(a)): Vector3 {
  return length === 0 ? [0, 0, 0] : [a[0] / length, a[1] / length, a[2] / length];
}
export const magnitude = (a: Readonly<Vector3>) => hypot(a[0], a[1], a[2]);
export function unitOr(a: Readonly<Vector3>, axis: Readonly<Vector3>, threshold = 0): Vector3 {
  const length = magnitude(a);
  return length > threshold ? unit(a, length) : [...axis];
}
export function scaledUnit(a: Readonly<Vector3>, length = magnitude(a)): Vector3 {
  return scale(a, 1 / (length || 1));
}
export const mix = (a: Readonly<Vector3>, b: Readonly<Vector3>, k: number): Vector3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const across = (a: Vector3): Vector3 => unit(cross(a, Math.abs(a[2]) < 0.9 * len(a) ? [0, 0, 1] : [1, 0, 0]));
export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;

export const asin = (x: number) => arcsin(clamp(x, -1, 1));
export const acos = (x: number) => arccos(clamp(x, -1, 1));
export const angle = (a: Vector3, b: Vector3) => atan2(len(cross(a, b)), dot(a, b));

export function spin(v: Vector3, n: Vector3, angleRad: number): Vector3 {
  const c = cos(angleRad), s = sin(angleRad), d = dot(n, v) * (1 - c), x = cross(n, v);
  return [v[0] * c + x[0] * s + n[0] * d, v[1] * c + x[1] * s + n[1] * d, v[2] * c + x[2] * s + n[2] * d];
}

export const qmul = (a: Readonly<Quat>, b: Readonly<Quat>): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = (q: Readonly<Quat>): Quat => [-q[0], -q[1], -q[2], q[3]];
export const qdot = (a: Quat, b: Quat) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export function qunit(q: Readonly<Quat>): Quat {
  const largest = Math.max(Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2]), Math.abs(q[3]));
  if (largest === 0) return [0, 0, 0, 1];
  const scaled: Quat = [q[0] / largest, q[1] / largest, q[2] / largest, q[3] / largest];
  const length = Math.sqrt(qdot(scaled, scaled));
  return [scaled[0] / length, scaled[1] / length, scaled[2] / length, scaled[3] / length];
}

export function rotate(q: Readonly<Quat>, v: Readonly<Vector3>): Vector3 {
  const u: Vector3 = [q[0], q[1], q[2]], t = scale(cross(u, v), 2);
  return add(add(v, t, q[3]), cross(u, t));
}
export const qangle = (a: Quat, b: Quat) => { const d = qmul(qinv(a), b); return 2 * atan2(Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), Math.abs(d[3])); };
// source: Shoemake (1985), spherical linear interpolation along the shorter arc.
export function slerp(from: Readonly<Quat>, to: Readonly<Quat>, k: number): Quat {
  const a = qunit(from), b = qunit(to);
  const dot = qdot(a, b), sign = dot < 0 ? -1 : 1;
  const angle = acos(Math.abs(dot)), denominator = sin(angle);
  const left = angle === 0 ? 1 - k : sin((1 - k) * angle) / denominator;
  const right = sign * (angle === 0 ? k : sin(k * angle) / denominator);
  return qunit([
    a[0] * left + b[0] * right, a[1] * left + b[1] * right,
    a[2] * left + b[2] * right, a[3] * left + b[3] * right,
  ]);
}

export function clampedSlerp(from: Readonly<Quat>, to: Readonly<Quat>, t: number): Quat {
  return slerp(from, to, clamp(t, 0, 1));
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
