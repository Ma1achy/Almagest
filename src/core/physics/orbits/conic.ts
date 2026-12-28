import { orbitalPeriodS } from './period';
import { broken } from '../../result';
import { asinh, atan2, cosh, pow, sin, sinh, turn } from '../../math/det';
import { add, across, cross, dot, len, PI, TAU, scale, unit, type Vector3 } from '../../math/vec';
import type { Metres, Radians, Seconds } from '../../units';

type GravityParamM3S2 = number;

export interface Elements {
  mu: GravityParamM3S2;
  q: Metres;
  e: number;
  inc: Radians;
  node: Radians;
  peri: Radians;
  tp: Seconds;
}
export interface State { r: Vector3; v: Vector3 }

export function stumpff(z: number): [c: number, s: number] {
  if (Math.abs(z) < 0.3) {
    let c = 0, s = 0;
    for (let i = 8; i >= 0; i--) { c = (1 - z * c) / ((2 * i + 1) * (2 * i + 2)); s = (1 - z * s) / ((2 * i + 2) * (2 * i + 3)); }
    return [c, s];
  }
  if (z > 0) { const w = Math.sqrt(z), h = sin(w / 2); return [2 * h * h / z, (w - sin(w)) / (z * w)]; }
  const w = Math.sqrt(-z); return [(cosh(w) - 1) / -z, (sinh(w) - w) / (-z * w)];
}

export function axes(o: Pick<Elements, 'inc' | 'node' | 'peri'>): [Vector3, Vector3, Vector3] {
  const { s: sn, c: cn } = turn(o.node / TAU);
  const { s: si, c: ci } = turn(o.inc / TAU);
  const { s: sw, c: cw } = turn(o.peri / TAU);
  return [[cn * cw - sn * sw * ci, sn * cw + cn * sw * ci, sw * si], [-cn * sw - sn * cw * ci, -sn * sw + cn * cw * ci, cw * si], [sn * si, -cn * si, ci]];
}
export const period = (o: Elements): Seconds => o.e < 1 ? orbitalPeriodS(o.q / (1 - o.e), o.mu) : Infinity;

export function anomaly(mu: GravityParamM3S2, q: Metres, e: number, dt: Seconds): number {
  const m = Math.sqrt(mu) * Math.abs(dt), al = (1 - e) / q;
  let x = m / q;
  if (al > 0) x = Math.min(x, PI / Math.sqrt(al));
  else {
    if (e > 0) x = Math.min(x, pow(6 * m / e, 1 / 3) * 1.0001);
    if (al < 0) { const k = Math.sqrt(-al); x = Math.min(x, asinh((m * k * k * k + x * k) / e) / k * 1.0001); }
  }
  for (let i = 0; i < 40; i++) {
    const z = al * x * x, [c, s] = stumpff(z), n = x - (e * x * x * x * s + q * x - m) / (q + e * x * x * c);
    if (!(Math.abs(n - x) > 1e-16 * Math.abs(x))) { x = n; break; }
    x = n;
  }
  return dt < 0 ? -x : x;
}
export const timeOf = (mu: number, q: number, e: number, x: number) => (e * x * x * x * stumpff((1 - e) / q * x * x)[1] + q * x) / Math.sqrt(mu);

// source: Stumpff universal variables, with x measured from periapsis.
function plane(q: Metres, e: number, x: number) {
  const z = (1 - e) / q * x * x;
  const [c, s] = stumpff(z);
  const across = x * (1 - z * s);
  return { u: q - x * x * c, w: Math.sqrt(q * (1 + e)) * across, r: q + e * x * x * c, c, across };
}

export type Basis = readonly [Readonly<Vector3>, Readonly<Vector3>, ...Readonly<Vector3>[]];

function inPlane([p, q]: Basis, u: number, w: number): Vector3 {
  return [p[0] * u + q[0] * w, p[1] * u + q[1] * w, p[2] * u + q[2] * w];
}

export function positionAtAnomaly(q: Metres, e: number, x: number, basis: Basis, scale: number): Vector3 {
  const { u, w } = plane(q, e, x);
  return inPlane(basis, scale * u, scale * w);
}

export function atAnomaly(o: Pick<Elements, 'mu' | 'q' | 'e'>, x: number, ax: Basis, positionScale = 1): State {
  const { mu, q, e } = o;
  const { u, w, r, c, across } = plane(q, e, x);
  const du = -Math.sqrt(mu) * across / r;
  const dw = Math.sqrt(mu * (1 + e) / q) * (1 - x * x * c / r);
  return { r: inPlane(ax, positionScale * u, positionScale * w), v: inPlane(ax, du, dw) };
}
export function atTime(o: Elements, t: number, ax = axes(o)): State {
  let dt = t - o.tp;
  if (o.e < 1) { const p = period(o); dt -= Math.round(dt / p) * p; }
  return atAnomaly(o, anomaly(o.mu, o.q, o.e, dt), ax);
}
export function through(mu: number, { r, v }: State, t: number): Elements {
  const R = len(r), h = cross(r, v), H = len(h);
  if (!(H > 1e-9 * R * len(v)) || !(R > 0)) broken('A straight fall is not a conic of this module', RangeError);
  let E = add(scale(cross(v, h), 1 / mu), r, -1 / R), e = len(E);
  if (e < 1e-13) { E = r; e = 0; }
  const q = H * H / mu / (1 + e), al = (1 - e) / q, sg = dot(r, v) / Math.sqrt(mu);
  const P = unit(E), W = unit(h);
  let x = 0;
  if (e < 0.1) x = atan2(dot(cross(P, r), W) * al / Math.sqrt(1 - e * e), dot(P, r) * al + e) / Math.sqrt(al);
  else x = al > 0 ? atan2(sg * Math.sqrt(al), 1 - R * al) / Math.sqrt(al) : al < 0 ? asinh(sg * Math.sqrt(-al) / e) / Math.sqrt(-al) : sg;
  const flat = Math.sqrt(W[0] * W[0] + W[1] * W[1]) < 1e-14;
  const N: Vector3 = flat ? [1, 0, 0] : unit([-W[1], W[0], 0]);
  return { mu, q, e, inc: atan2(Math.sqrt(W[0] * W[0] + W[1] * W[1]), W[2]), node: flat ? 0 : atan2(N[1], N[0]),
    peri: atan2(dot(cross(N, P), W), dot(N, P)), tp: t - timeOf(mu, q, e, x) };
}
export function circle(mu: number, q: number, pole: Vector3, t: number, from?: Vector3): Elements {
  const W = unit(pole); let P = from ? add(from, W, -dot(from, W)) : across(W); P = unit(P);
  return through(mu, { r: scale(P, q), v: scale(cross(W, P), Math.sqrt(mu / q)) }, t);
}
export function anomalyAt(o: Elements, R: number): number {
  const { q, e } = o, al = (1 - e) / q;
  if (R < q || (e < 1 && R > q * (1 + e) / (1 - e))) return NaN;
  if (Math.abs(al * R) < 1e-9) return Math.sqrt(2 * (R - q) / e);
  const c = (1 - R * al) / e;
  return al > 0 ? atan2(Math.sqrt(Math.max(0, (1 - c) * (1 + c))), c) / Math.sqrt(al) : asinh(Math.sqrt(Math.max(0, (c - 1) * (c + 1)))) / Math.sqrt(-al);
}
