/** Small vectors in doubles, by + - * / and roots alone: the same bits on every machine. Metres on the axes of a body's turning ground. */
export type Vector3 = [number, number, number];
export const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vector3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const add = (a: Vector3, b: Vector3): Vector3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vector3, s: number): Vector3 => [a[0] * s, a[1] * s, a[2] * s];
export const along = (a: Vector3, b: Vector3, s: number): Vector3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vector3): Vector3 => { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1]; };
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const flat = (a: Vector3, n: Vector3): Vector3 => along(a, n, -dot(a, n));
export const aside = (n: Vector3): Vector3 => { const a = Math.abs(n[0]) < 0.6 ? [1, 0, 0] as Vector3 : [0, 1, 0] as Vector3; return unit(cross(n, a)); };
export function carry(v: Vector3, a: Vector3, b: Vector3): Vector3 {
  const c = 1 + dot(a, b);
  if (c < 1e-12) return mul(v, -1);
  const w = cross(a, b), x = cross(w, v), y = cross(w, x);
  return [v[0] + x[0] + y[0] / c, v[1] + x[1] + y[1] / c, v[2] + x[2] + y[2] / c];
}
export type Turn = [Vector3, Vector3, Vector3];
export const into = (m: Turn, v: Vector3): Vector3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const outOf = (m: Turn, v: Vector3): Vector3 => [
  m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
