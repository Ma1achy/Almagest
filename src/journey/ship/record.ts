import { broken, succeeded } from '../../core/result';
import { cos as turnCos, sin as turnSin } from '../../core/math/det';
import { moment, read, seconds, steps, type Moment } from '../../universe/time/clock';
import { atTime, axes, type Elements, type State } from '../../core/physics/orbits/conic';
import { System } from '../worlds/system';
import { easeSlope, thrustAt, warpAt, type Thrust, type Warp } from './powered';
import { add, clamp, cross, ease, len, qdot, qunit, scale, sub, type Quat, type Vector3 } from '../../core/math/vec';

type Metres = number;
type MetresPerS = number;
type MetresPerS2 = number;
type Radians = number;
type Seconds = number;
type Share = number;

export interface Piece {
  kind: string;
  frame: string;
  t0: Seconds;
  t1: Seconds;
  name?: string;
}
export interface Coast extends Piece { kind: 'coast'; path: Elements }
export interface Burn extends Piece {
  kind: 'burn';
  before: Elements;
  after: Elements;
  at: Seconds;
  dv: MetresPerS;
  by: 'engine' | 'air';
  gap?: Vector3;
}
export interface Ground extends Piece {
  kind: 'ground';
  from: Vector3;
  ahead: Vector3;
  along: Six;
  side: Six;
  up: Six;
}
export type Six = [v0: number, d0: number, dd0: number, v1: number, d1: number, dd1: number];
export type AnyPiece = Coast | Burn | Ground | Thrust | Warp;

export type EventKind =
  | 'leave' | 'burn' | 'turn' | 'closest' | 'sunrise' | 'sunset' | 'eclipse' | 'rings' | 'gap'
  | 'crescent' | 'rise' | 'aurora' | 'storm' | 'shadows' | 'enter' | 'exit' | 'air' | 'arrive' | 'land';
export interface JourneyEvent {
  kind: EventKind;
  t: Seconds;
  lasts: Seconds;
  at: string;
  with?: string;
  says: string;
  worth: Share;
  size?: Radians;
}
export interface Pace { step: Seconds; rates: number[] }
export interface Gaze { step: Seconds; at: Quat[]; lens: Radians[] }
export interface Place {
  world: string;
  how: 'orbit' | 'ground' | 'pass' | 'point';
  height?: Metres;
  lat?: Radians;
  lon?: Radians;
}
export interface Journey {
  version: 1;
  system: string;
  start: string;
  from: Place;
  to: Place;
  via?: Place[];
  kind: string;
  worlds: 'true' | 'held';
  dv: MetresPerS;
  budget: MetresPerS | null;
  pieces: AnyPiece[];
  events: JourneyEvent[];
  pace: Pace;
  gaze: Gaze;
}

type Since = (epochS: Seconds) => Seconds;
export type Mover = (piece: Piece, t: Seconds, sys: System, since: Since, elapsed?: Moment) => State & { aboard?: number };
const movers = new Map<string, Mover>();
export function mover<P extends Piece>(kind: string, f: (piece: P, t: Seconds, sys: System, since: Since, elapsed?: Moment) => ReturnType<Mover>) {
  movers.set(kind, (piece, t, sys, since, elapsed) => f(piece as P, t, sys, since, elapsed));
}
export function along(p: Piece, t: Seconds, sys: System, since: Since = epochS => t - epochS, elapsed?: Moment): ReturnType<Mover> {
  const f = movers.get(p.kind);
  if (!f) broken(`No way of moving called ${p.kind}`, RangeError);
  return f(p, t, sys, since, elapsed);
}
const drawn = new WeakMap<Elements, { axes: [Vector3, Vector3, Vector3]; relative: Elements }>();
function orbitRecord(path: Elements) {
  let orbit = drawn.get(path);
  if (!orbit) drawn.set(path, orbit = { axes: axes(path), relative: { ...path, tp: 0 } });
  return orbit;
}
export const frameOf = (path: Elements) => orbitRecord(path).axes;
const onConic = (path: Elements, since: Since) => {
  const orbit = orbitRecord(path);
  return atTime(orbit.relative, since(path.tp), orbit.axes);
};
mover<Coast>('coast', (p, _t, _sys, since) => onConic(p.path, since));
mover<Thrust>('thrust', (p, _t, _sys, since) => thrustAt(p, since(p.t0)));
mover<Warp>('warp', (p, _t, _sys, since) => warpAt(p, since(p.t0)));

const push = (x: number) => 140 * x * x * x * (1 - x) * (1 - x) * (1 - x);
const push1 = (x: number) => x * x * x * x * (35 + x * (-84 + x * (70 - 20 * x)));
const push2 = (x: number) => x * x * x * x * x * (7 + x * (-14 + x * (10 - 2.5 * x)));
export function thrust(p: Burn, t: Seconds): { push: MetresPerS2; done: MetresPerS } {
  const T = p.t1 - p.t0, x = clamp((t - p.t0) / T, 0, 1);
  return { push: p.dv / T * push(x), done: p.dv * push1(x) };
}
mover<Burn>('burn', (p, _t, _sys, since) => {
  const T = p.t1 - p.t0, x = clamp(since(p.t0) / T, 0, 1), s = since(p.at), a = onConic(p.before, since), b = onConic(p.after, since);
  const f = T * push2(x), f1 = push1(x), m: Vector3 = p.gap ?? [0, 0, 0], d = sub(sub(b.r, a.r), m), w = sub(b.v, a.v), k = ease(x), k1 = easeSlope(x) / T;
  if (Math.abs(s) < 1e-4 * T) return { r: add(add(a.r, w, f), m, k), v: add(add(a.v, w, f1), m, k1) };
  const D = scale(d, 1 / s), D1 = scale(sub(w, D), 1 / s);
  return { r: add(add(a.r, D, f), m, k), v: add(add(add(a.v, D, f1), D1, f), m, k1) };
});
export function curve(k: Six, T: number, t: number): [value: number, speed: number, push: number] {
  const [a, b, c, A, B, C] = k, x = t / T, d = A - a - b * T - c * T * T / 2, e = (B - b - c * T) * T, f = (C - c) * T * T;
  const p = 10 * d - 4 * e + f / 2, q = -15 * d + 7 * e - f, r = 6 * d - 3 * e + f / 2;
  return [a + t * (b + t * c / 2) + x * x * x * (p + x * (q + x * r)), b + c * t + x * x * (3 * p + x * (4 * q + 5 * r * x)) / T, c + x * (6 * p + x * (12 * q + 20 * r * x)) / (T * T)];
}
// source: OURS, a piece over the ground counts its height from the figure, which rises and falls beneath it
function figureAlong(p: Ground, T: number, s: number, sys: System): { rise: Metres; climbs: MetresPerS } {
  if (!sys.get(p.frame).datum) return { rise: 0, climbs: 0 };
  const side = cross(p.from, p.ahead), at = (x: number) => {
    const [a] = curve(p.along, T, x), [b] = curve(p.side, T, x), cb = turnCos(b);
    return sys.riseM(p.frame, add(add(scale(p.from, turnCos(a) * cb), p.ahead, turnSin(a) * cb), side, turnSin(b)));
  };
  return { rise: at(s), climbs: (at(s + 0.5) - at(s - 0.5)) };
}
mover<Ground>('ground', (p, t, sys, since, elapsed) => {
  const T = p.t1 - p.t0, s = clamp(since(p.t0), 0, T), [a, a1] = curve(p.along, T, s), [b, b1] = curve(p.side, T, s), [h, h1] = curve(p.up, T, s);
  const g = sys.ground(p.frame, elapsed ?? t), turned = (v: Vector3): Vector3 => add(add(scale(g.x, v[0]), g.y, v[1]), g.z, v[2]);
  const { rise, climbs } = figureAlong(p, T, s, sys), high = h + rise;
  const X = turned(p.from), Y = turned(p.ahead), Z = cross(X, Y), ca = turnCos(a), sa = turnSin(a), cb = turnCos(b), sb = turnSin(b);
  const out = add(scale(add(scale(X, ca), Y, sa), cb), Z, sb), on = add(scale(X, -sa), Y, ca), over = add(scale(add(scale(X, ca), Y, sa), -sb), Z, cb);
  const v = add(add(scale(out, h1 + climbs), on, high * cb * a1), over, high * b1);
  const middle = sys.middle(p.frame, g), r = middle ? add(scale(out, high), middle) : scale(out, high);
  return { r, v: add(v, cross(g.w, r)) };
});

interface Flown<P extends Piece = Piece> { readonly pieces: readonly P[] }
export function pieceAt<P extends Piece>(j: Flown<P>, t: Seconds | Moment): P {
  let a = 0, b = j.pieces.length - 1;
  while (a < b) {
    const m = (a + b) >> 1, endS = j.pieces[m]!.t1;
    if (typeof t === 'bigint' ? t < steps(endS) : t < endS) b = m; else a = m + 1;
  }
  return j.pieces[a]!;
}
export function alongAtMoment(p: Piece, elapsed: Moment, sys: System) {
  return along(p, seconds(elapsed), sys, epochS => {
    const epoch = steps(epochS);
    return seconds(elapsed - epoch) + (seconds(epoch) - epochS);
  }, elapsed);
}
export function stateAt(j: Flown, t: number, sys: System) { const p = pieceAt(j, t); return { frame: p.frame, ...along(p, t, sys) }; }
export function seenFrom(j: Flown, world: string, t: number, sys: System): State {
  const s = stateAt(j, t, sys), o = sys.from(world, s.frame, t); return { r: add(o.r, s.r), v: add(o.v, s.v) };
}
export const span = (j: Flown): [number, number] => [j.pieces[0]!.t0, j.pieces[j.pieces.length - 1]!.t1];
export function seams(j: Pick<Journey, 'pieces'>, sys: System): { place: Metres; speed: MetresPerS; worst: number } {
  let place = 0, speed = 0, worst = 0;
  for (let i = 1; i < j.pieces.length; i++) {
    const a = j.pieces[i - 1]!, b = j.pieces[i]!, t = b.t0, x = along(a, t, sys), y = along(b, t, sys), o = sys.from(a.frame, b.frame, t);
    const d = len(sub(add(o.r, y.r), x.r)), w = len(sub(add(o.v, y.v), x.v));
    if (d > place) { place = d; worst = i; } speed = Math.max(speed, w);
  }
  return { place, speed, worst };
}

const weights = (x: number): [number, number, number, number] => [(1 - x) * (1 - x) * (1 - x) / 6, (4 + x * x * (3 * x - 6)) / 6, (1 + 3 * x * (1 + x * (1 - x))) / 6, x * x * x / 6];
const sums = (x: number): [number, number, number, number] => { const y = 1 - x, x4 = x * x * x * x; return [(1 - y * y * y * y) / 24, (4 * x + 0.75 * x4 - 2 * x * x * x) / 6, (x + 1.5 * x * x + x * x * x - 0.75 * x4) / 6, x4 / 24]; };
const totals = new WeakMap<number[], Float64Array>();
function table(p: Pace, t0: number) {
  let T = totals.get(p.rates);
  if (!T) {
    const n = p.rates.length - 3, r = p.rates; T = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) T[i + 1] = T[i]! + p.step * (r[i]! + 11 * r[i + 1]! + 11 * r[i + 2]! + r[i + 3]!) / 24;
    totals.set(r, T);
  }
  return { T, t0 };
}
export const watch = (j: Pick<Journey, 'pace'>): Seconds => (j.pace.rates.length - 3) * j.pace.step;
export function paceAt(j: Pick<Journey, 'pace' | 'pieces'>, u: number): { t: number; rate: number } {
  const p = j.pace, n = p.rates.length - 3, x = clamp(u / p.step, 0, n), i = Math.min(n - 1, Math.floor(x)), f = x - i, w = weights(f), s = sums(f), { T, t0 } = table(p, span(j)[0]);
  let t = t0 + T[i]!, rate = 0;
  for (let k = 0; k < 4; k++) { t += p.step * s[k]! * p.rates[i + k]!; rate += w[k]! * p.rates[i + k]!; }
  return { t, rate };
}
export function watchAt(j: Pick<Journey, 'pace' | 'pieces'>, t: number): number {
  let a = 0, b = watch(j);
  if (t <= paceAt(j, a).t) return a; if (t >= paceAt(j, b).t) return b;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (paceAt(j, m).t < t) a = m; else b = m; }
  return (a + b) / 2;
}
export function gazeAt(g: Gaze, u: number): { q: Quat; lens: number } {
  const n = g.at.length - 3, x = clamp(u / g.step, 0, n), i = Math.min(n - 1, Math.floor(x)), w = weights(x - i), ref = g.at[i + 1]!, q: Quat = [0, 0, 0, 0]; let lens = 0;
  for (let k = 0; k < 4; k++) { const a = g.at[i + k]!, s = w[k]! * (qdot(a, ref) < 0 ? -1 : 1); for (let c = 0; c < 4; c++) q[c]! += s * a[c]!; lens += w[k]! * g.lens[i + k]!; }
  return { q: qunit(q), lens };
}
export const momentAt = (j: Pick<Journey, 'start' | 'worlds'>, t: number) => {
  const start = read(j.start);
  if (!start.ok || j.worlds === 'held') return start;
  return succeeded(moment(start.value + steps(t)));
};
