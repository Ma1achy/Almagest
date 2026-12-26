/** Small vectors in doubles, by + - * / and roots alone: the same bits on every machine. Metres on the axes of a body's turning ground. */
export type V3 = [number, number, number];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
/** a + b s */
export const along = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1]; };
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** The part of `a` square to the unit vector `n`. */
export const flat = (a: V3, n: V3): V3 => along(a, n, -dot(a, n));
/** Some unit vector square to the unit vector `n`. */
export const aside = (n: V3): V3 => { const a = Math.abs(n[0]) < 0.6 ? [1, 0, 0] as V3 : [0, 1, 0] as V3; return unit(cross(n, a)); };
/** The least turn that takes unit vector `a` to unit vector `b`, done to `v`. */
export function carry(v: V3, a: V3, b: V3): V3 {
  const c = 1 + dot(a, b);
  if (c < 1e-12) return mul(v, -1);
  const w = cross(a, b), x = cross(w, v), y = cross(w, x);
  return [v[0] + x[0] + y[0] / c, v[1] + x[1] + y[1] / c, v[2] + x[2] + y[2] / c];
}
/** Rows of a turn times a vector, and the way back. */
export type Turn = [V3, V3, V3];
export const into = (m: Turn, v: V3): V3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const outOf = (m: Turn, v: V3): V3 => [
  m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
