// The ways of moving that the shared record lacks, each a closed form of journey time (`track` alone is a stored curve).
// Import this file once and every reader of a journey (camera, seams, overlay) understands them. Metres, seconds, radians.
import { cos, exp, log, pow, sin } from '../../universe/det';
import { atTime, type Elements, type State } from '../orbits/conic';
import { frameOf, mover, type Piece } from '../record';
import { add, asinh, clamp, cosh, cross, dot, len, PI, scale, sinh, sub, unit, type V3 } from '../orbits/vec';

/** A soft step (3x^2 - 2x^3), its sum and the sum of that. A push built from it has no jerk without bound. */
export const soft = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
export const soft1 = (x: number) => x <= 0 ? 0 : x >= 1 ? x - 0.5 : x * x * x * (1 - x / 2);
export const soft2 = (x: number) => x <= 0 ? 0 : x >= 1 ? 0.15 + (x - 1) * x / 2 : x * x * x * x * (0.25 - x / 10);
/** A push of 1 from a to b that comes and goes over h: itself, summed once, summed twice, at t. */
export function pulse(t: number, a: number, b: number, h: number): [number, number, number] {
  const x = (t - a) / h, y = (t - b + h) / h; return [soft(x) - soft(y), h * (soft1(x) - soft1(y)), h * h * (soft2(x) - soft2(y))];
}

/** Meet and brake: a steady push for the first half, a turn, a steady push for the second. Lands on a moving goal with its speed. */
export interface Meet extends Piece { kind: 'meet'; r: V3; v: V3; /** Change of speed per second in each half, pull included. */ go: V3; stop: V3; /** Length of the turn with engines off, s. */ turn: number; /** s for the push to come and go. */ ease: number }
const halves = (p: Pick<Meet, 't0' | 't1' | 'turn' | 'ease'>, s: number) => { const T = p.t1 - p.t0; return [pulse(s, 0, (T - p.turn) / 2, p.ease), pulse(s, (T + p.turn) / 2, T, p.ease)] as const; };
mover<Meet>('meet', (p, t) => {
  const s = clamp(t - p.t0, 0, p.t1 - p.t0), [a, b] = halves(p, s);
  return { r: add(add(add(p.r, p.v, s), p.go, a[2]), p.stop, b[2]), v: add(add(p.v, p.go, a[1]), p.stop, b[1]) };
});
/** Its change of speed per second at t (what the engine gives is this less the pull of the worlds). */
export function meetPush(p: Meet, t: number): V3 { const [a, b] = halves(p, clamp(t - p.t0, 0, p.t1 - p.t0)); return add(scale(p.go, a[0]), p.stop, b[0]); }
/** The two pushes that take one state to another in the given time: two equations, two unknowns, always one answer. */
export function meet(frame: string, t0: number, from: State, to: State, T: number, turn = 0.04 * T, ease = 0.04 * T): Meet {
  const [a, b] = halves({ t0: 0, t1: T, turn, ease }, T), dv = sub(to.v, from.v), dr = sub(sub(to.r, from.r), scale(from.v, T)), D = a[1] * b[2] - b[1] * a[2];
  return { kind: 'meet', frame, t0, t1: t0 + T, r: from.r, v: from.v, turn, ease,
    go: scale(sub(scale(dv, b[2]), scale(dr, b[1])), 1 / D), stop: scale(sub(scale(dr, a[1]), scale(dv, a[2])), 1 / D) };
}
/** The shortest such trip on which no half needs more than `push`. `goal` says where the goal is at any time. */
export function meetSoonest(frame: string, t0: number, from: State, goal: (t: number) => State, push: number, turn?: number): Meet {
  const shape = (T: number) => { const u = turn === undefined ? 0.04 * T : Math.min(turn, 0.2 * T); return meet(frame, t0, from, goal(t0 + T), T, u, Math.min(0.04 * T, Math.max(u / 2, 0.01 * T))); };
  const need = (T: number) => { const m = shape(T); return Math.max(len(m.go), len(m.stop)); };
  let a = 0.2 * Math.sqrt(len(sub(goal(t0).r, from.r)) / push), b = a;
  for (let i = 0; i < 400 && need(b) > push; i++) { a = b; b *= 1.05; }
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (need(m) > push) a = m; else b = m; }
  return shape(b);
}

/** Spiral: a faint push along the way, round and round. Circles that widen: right to the first order in push over pull. */
export interface Spiral extends Piece {
  kind: 'spiral'; mu: number; /** Direction from the middle at t0, and the way it goes round (unit, square to it). */ x: V3; y: V3;
  /** Speed at t0 and at t1, m/s. */ v0: number; v1: number; /** s for the push to come and go. */ ease: number;
}
/** Points and weights of an eight-point sum, exact to the fifteenth power: v^3 is a polynomial of the twelfth. */
const GAUSS: [number, number][] = [[0.18343464249564980, 0.36268378337836198], [0.52553240991632899, 0.31370664587788729], [0.79666647741362674, 0.22238103445337447], [0.96028985649753623, 0.10122853629037626]];
function spiralAt(p: Spiral, s: number) {
  const T = p.t1 - p.t0, h = p.ease, f = (p.v1 - p.v0) / (T - h), V = (x: number) => p.v0 + f * pulse(x, 0, T, h)[1];
  const some = (a: number, b: number) => { let q = 0; for (const [x, w] of GAUSS) { const c = (a + b) / 2, d = (b - a) / 2 * x, u = V(c - d), v = V(c + d); q += w * (u * u * u + v * v * v); } return q * (b - a) / 2; };
  const cut = [0, h, T - h, T]; let turn = 0;
  for (let i = 0; i < 3; i++) if (s > cut[i]!) turn += some(cut[i]!, Math.min(s, cut[i + 1]!));
  const v = V(s); return { v, dv: f * pulse(s, 0, T, h)[0], turn: turn / p.mu };
}
mover<Spiral>('spiral', (p, t) => {
  const { v, dv, turn } = spiralAt(p, clamp(t - p.t0, 0, p.t1 - p.t0)), r = p.mu / (v * v), c = cos(turn), s = sin(turn), out = add(scale(p.x, c), p.y, s), on = add(scale(p.x, -s), p.y, c);
  return { r: scale(out, r), v: add(scale(on, v), out, -2 * r * dv / v) };
});
/** Turns round the middle, whole and part. */
export const spiralTurns = (p: Spiral) => spiralAt(p, p.t1 - p.t0).turn / (2 * PI);
/** From a circle, at a push of `push` m/s2, to the circle of radius R. */
export function spiral(frame: string, mu: number, t0: number, from: State, R: number, push: number): Spiral {
  const r = len(from.r), x = scale(from.r, 1 / r), y = unit(add(from.v, x, -dot(from.v, x))), v0 = Math.sqrt(mu / r), v1 = Math.sqrt(mu / R), T0 = Math.abs(v1 - v0) / push, ease = 0.05 * T0;
  return { kind: 'spiral', frame, mu, t0, t1: t0 + T0 + ease, x, y, v0, v1, ease };
}
/** Edelbaum's cost of a spiral that also tilts its plane by `tilt`: m/s. */
export const spiralCost = (v0: number, v1: number, tilt: number) => Math.sqrt(v0 * v0 + v1 * v1 - 2 * v0 * v1 * cos(Math.min(PI, PI / 2 * tilt)));

/** Sail: a mirror held at one angle to the star's light follows a spiral that meets every circle at the same slant. Exact. */
export interface Sail extends Piece { kind: 'sail'; mu: number; x: V3; y: V3; r0: number; /** Push of light over pull of the star. */ light: number; /** Tilt of the mirror; negative falls inward. */ tilt: number }
export function sailShape(light: number, tilt: number) {
  const c = cos(tilt), s = sin(tilt), q = 2 * light * c * c * s / (1 - light * c * c * c), k = Math.abs(q) < 1e-9 ? q / 2 : (1 - Math.sqrt(1 - 2 * q * q)) / q;
  return { /** Outward over onward speed. */ slope: k, /** v^2 r / mu */ w: 1 - light * c * c * (c - s * k) };
}
export const sailTime = (mu: number, r0: number, r1: number, light: number, tilt: number) => { const { slope: k, w } = sailShape(light, tilt); return 2 / 3 * (r1 * Math.sqrt(r1) - r0 * Math.sqrt(r0)) / Math.sqrt(mu * w) * Math.sqrt(1 + k * k) / k; };
mover<Sail>('sail', (p, t) => {
  const { slope: k, w } = sailShape(p.light, p.tilt), n = Math.sqrt(1 + k * k), sg = k / n, r = pow(p.r0 * Math.sqrt(p.r0) + 1.5 * Math.sqrt(p.mu * w) * sg * (t - p.t0), 2 / 3), a = log(r / p.r0) / k;
  const c = cos(a), s = sin(a), out = add(scale(p.x, c), p.y, s), on = add(scale(p.x, -s), p.y, c), v = Math.sqrt(p.mu * w / r);
  return { r: scale(out, r), v: scale(add(scale(out, k), on), v / n) };
});

/** Light brake: a sail so thin that light outweighs the star's pull flies the far branch of a hyperbola, slowest where closest. */
export interface Repel extends Piece { kind: 'repel'; /** Push less pull, m3/s2: above 0. */ mu: number; /** m */ a: number; e: number; /** Direction to the closest point, and along the way there. */ x: V3; y: V3; /** Time of the closest point. */ tp: number }
mover<Repel>('repel', (p, t) => {
  const m = Math.sqrt(p.mu / p.a) / p.a * (t - p.tp); let f = asinh(m / (p.e + 1));
  // m(f) = e sinh f + f bends one way on either side of 0: Newton from outside comes straight in.
  f = m < 0 ? Math.min(f, -Math.min(-m, asinh(-m / p.e))) : Math.max(f, Math.min(m, asinh(m / p.e)));
  for (let i = 0; i < 40; i++) { const d = (p.e * sinh(f) + f - m) / (p.e * cosh(f) + 1); f -= d; if (Math.abs(d) < 1e-15 * (1 + Math.abs(f))) break; }
  const C = cosh(f), S = sinh(f), k = Math.sqrt(p.e * p.e - 1), n = Math.sqrt(p.mu / p.a) / (p.e * C + 1);
  return { r: add(scale(p.x, p.a * (p.e + C)), p.y, p.a * k * S), v: add(scale(p.x, n * S), p.y, n * k * C) };
});

/** Hook: held at the tip of a long line that turns as it flies round a world. */
export interface Hook extends Piece { kind: 'hook'; path: Elements; /** m */ line: number; /** Turning of the line, rad/s, along the way of its orbit. */ rate: number; /** Direction to the tip at t0, and a quarter turn on. */ x: V3; y: V3 }
mover<Hook>('hook', (p, t) => {
  const s = atTime(p.path, t, frameOf(p.path)), a = p.rate * (t - p.t0), c = cos(a), n = sin(a);
  return { r: add(add(s.r, p.x, p.line * c), p.y, p.line * n), v: add(add(s.v, p.x, -p.line * p.rate * n), p.y, p.line * p.rate * c) };
});

/** Track: a path with no closed form (three bodies pull at once), found once when it is planned and kept as places and speeds. */
export interface Track extends Piece { kind: 'track'; at: number[]; /** Six numbers a knot: place, speed. */ knots: number[] }
mover<Track>('track', (p, t) => {
  let a = 0, b = p.at.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (p.at[m]! <= t) a = m; else b = m; }
  const h = p.at[b]! - p.at[a]!, x = clamp((t - p.at[a]!) / h, 0, 1), k = p.knots, r: V3 = [0, 0, 0], v: V3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const A = k[a * 6 + i]!, V = k[a * 6 + 3 + i]! * h, d = k[b * 6 + i]! - A, W = k[b * 6 + 3 + i]! * h, c2 = 3 * d - 2 * V - W, c3 = V + W - 2 * d;
    r[i] = A + x * (V + x * (c2 + x * c3)); v[i] = (V + x * (2 * c2 + 3 * x * c3)) / h;
  }
  return { r, v };
});

/** What thin air takes from a pass: column along the path over its lowest point, change of speed, hardest push. Air thins by e in `H`. */
export function airPass(mu: number, q: number, e: number, density: number, H: number, load: number) {
  const v = Math.sqrt(mu * (1 + e) / q), column = density * Math.sqrt(2 * PI * H * q * (1 + e) / Math.max(e, 0.02)), dv = v * (1 - exp(-column / (2 * load)));
  return { v, column, dv, push: density * v * v / (2 * load), /** W/m2 on a nose of 1 m (Sutton and Graves). */ heat: 1.74e-4 * Math.sqrt(density) * v * v * v };
}
/** Pole of a plane from two directions. */
export const pole = (a: V3, b: V3) => unit(cross(a, b));
