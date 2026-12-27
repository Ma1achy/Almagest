// One conic, asked for at any moment. Ellipse, parabola and hyperbola go through the same universal-variable sums from the
// closest point, so nothing special happens near a parabola. Metres, seconds, radians; right-handed axes.
import { cos, pow, sin } from '../../universe/det';
import { add, across, asinh, atan2, cosh, cross, dot, len, PI, scale, sinh, TAU, unit, type V3 } from './vec';

export interface Elements {
  /** Pull of the body in the focus, m3/s2. */ mu: number;
  /** Closest distance to the focus, m. */ q: number;
  /** 0 circle, under 1 ellipse, 1 parabola, over 1 hyperbola. */ e: number;
  inc: number; node: number; peri: number;
  /** Journey time of (one) closest passage, s. */ tp: number;
}
export interface State { r: V3; v: V3 }

/** Stumpff's sums C(z), S(z). */
export function stumpff(z: number): [c: number, s: number] {
  if (Math.abs(z) < 0.3) {
    let c = 0, s = 0;
    for (let i = 8; i >= 0; i--) { c = (1 - z * c) / ((2 * i + 1) * (2 * i + 2)); s = (1 - z * s) / ((2 * i + 2) * (2 * i + 3)); }
    return [c, s];
  }
  if (z > 0) { const w = Math.sqrt(z), h = sin(w / 2); return [2 * h * h / z, (w - sin(w)) / (z * w)]; }
  const w = Math.sqrt(-z); return [(cosh(w) - 1) / -z, (sinh(w) - w) / (-z * w)];
}

/** Axes of the orbit: P to the closest point, Q along the motion there, W its pole. */
export function axes(o: Pick<Elements, 'inc' | 'node' | 'peri'>): [V3, V3, V3] {
  const sn = sin(o.node), cn = cos(o.node), si = sin(o.inc), ci = cos(o.inc), sw = sin(o.peri), cw = cos(o.peri);
  return [[cn * cw - sn * sw * ci, sn * cw + cn * sw * ci, sw * si], [-cn * sw - sn * cw * ci, -sn * sw + cn * cw * ci, cw * si], [sn * si, -cn * si, ci]];
}
export const period = (o: Elements) => { const a = o.q / (1 - o.e); return o.e < 1 ? TAU * a * Math.sqrt(a / o.mu) : Infinity; };

/** The universal anomaly at dt after the closest point. Newton comes down on a hollow curve from above: it cannot miss. */
export function anomaly(mu: number, q: number, e: number, dt: number): number {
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
/** Time from the closest point to a universal anomaly. */
export const timeOf = (mu: number, q: number, e: number, x: number) => (e * x * x * x * stumpff((1 - e) / q * x * x)[1] + q * x) / Math.sqrt(mu);

/** Place and speed at a universal anomaly. */
export function atAnomaly(o: Elements, x: number, ax = axes(o)): State {
  const [P, Q] = ax, { mu, q, e } = o, z = (1 - e) / q * x * x, [c, s] = stumpff(z), k = Math.sqrt(mu);
  const u = q - x * x * c, w = Math.sqrt(q * (1 + e)) * (x * (1 - z * s)), r = q + e * x * x * c;
  const du = -k * x * (1 - z * s) / r, dw = Math.sqrt(mu * (1 + e) / q) * (1 - x * x * c / r);
  return { r: [P[0] * u + Q[0] * w, P[1] * u + Q[1] * w, P[2] * u + Q[2] * w], v: [P[0] * du + Q[0] * dw, P[1] * du + Q[1] * dw, P[2] * du + Q[2] * dw] };
}
/** Place and speed at journey time t. */
export function atTime(o: Elements, t: number, ax = axes(o)): State {
  let dt = t - o.tp;
  if (o.e < 1) { const p = period(o); dt -= Math.round(dt / p) * p; }
  return atAnomaly(o, anomaly(o.mu, o.q, o.e, dt), ax);
}
/** The conic through a place with a speed at time t. A straight fall (no turning) is refused. */
export function through(mu: number, { r, v }: State, t: number): Elements {
  const R = len(r), h = cross(r, v), H = len(h);
  if (!(H > 1e-9 * R * len(v)) || !(R > 0)) throw new RangeError('A straight fall is not a conic of this module');
  let E = add(scale(cross(v, h), 1 / mu), r, -1 / R), e = len(E);
  if (e < 1e-13) { E = r; e = 0; }
  const q = H * H / mu / (1 + e), al = (1 - e) / q, sg = dot(r, v) / Math.sqrt(mu);
  const P = unit(E), W = unit(h);
  let x = 0;
  // Near a circle the closest point is loose: measure from the P that was chosen, so that the two errors cancel.
  if (e < 0.1) x = atan2(dot(cross(P, r), W) * al / Math.sqrt(1 - e * e), dot(P, r) * al + e) / Math.sqrt(al);
  else x = al > 0 ? atan2(sg * Math.sqrt(al), 1 - R * al) / Math.sqrt(al) : al < 0 ? asinh(sg * Math.sqrt(-al) / e) / Math.sqrt(-al) : sg;
  const flat = Math.sqrt(W[0] * W[0] + W[1] * W[1]) < 1e-14;
  const N: V3 = flat ? [1, 0, 0] : unit([-W[1], W[0], 0]);
  return { mu, q, e, inc: atan2(Math.sqrt(W[0] * W[0] + W[1] * W[1]), W[2]), node: flat ? 0 : atan2(N[1], N[0]),
    peri: atan2(dot(cross(N, P), W), dot(N, P)), tp: t - timeOf(mu, q, e, x) };
}
/** A circle at distance q round a pole, passing over `from` (or a fixed place) at time t. */
export function circle(mu: number, q: number, pole: V3, t: number, from?: V3): Elements {
  const W = unit(pole); let P = from ? add(from, W, -dot(from, W)) : across(W); P = unit(P);
  return through(mu, { r: scale(P, q), v: scale(cross(W, P), Math.sqrt(mu / q)) }, t);
}
/** Universal anomalies where the distance is R (outbound one; the inbound one is its negative), or NaN if never. */
export function anomalyAt(o: Elements, R: number): number {
  const { q, e } = o, al = (1 - e) / q;
  if (R < q || (e < 1 && R > q * (1 + e) / (1 - e))) return NaN;
  if (Math.abs(al * R) < 1e-9) return Math.sqrt(2 * (R - q) / e);
  const c = (1 - R * al) / e;                                   // cos E or cosh H
  return al > 0 ? atan2(Math.sqrt(Math.max(0, (1 - c) * (1 + c))), c) / Math.sqrt(al) : asinh(Math.sqrt(Math.max(0, (c - 1) * (c + 1)))) / Math.sqrt(-al);
}
