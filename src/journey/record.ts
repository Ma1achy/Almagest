// THE JOURNEY RECORD, shared by every way of moving (orbits here; BURN and WARP from fast-travel; the catalogue and the ship from
// ship-and-manoeuvres). A journey is plain JSON: a short list of pieces with times, a pace, a gaze and named events. Anything
// about any moment of it is asked for directly: nothing is stepped, nothing remembers. Metres, seconds, radians; right-handed.
//
// THREE TIMES
//   moment   the universe's clock (universe/time/clock.ts), whole steps in a bigint. `start` holds it, written as text.
//   t        journey time: seconds of the worlds' clock since `start`, a double.
//   u        watch time: seconds the person in the chair has waited, a double. pace turns u into t.
//
// ADDING A WAY OF MOVING: give the piece a new `kind`, keep the fields of Piece, and call `mover(kind, fn)` once with a pure
// function (piece, t, sys) -> state. Pieces join end to end: t1 of one is t0 of the next, and place and speed must agree there
// (`seams` measures it). Everything else (camera, pace, overlay, clearance, events) then works on it unchanged.
import { cos as turnCos, sin as turnSin } from '../universe/det';
import type { Moment } from '../universe/time/clock';
import { moment, read, steps } from '../universe/time/clock';
import { atTime, axes, type Elements, type State } from './orbits/conic';
import { System } from './system';
import { add, clamp, cross, dot, ease, len, qdot, qunit, scale, sub, unit, type Quat, type V3 } from './orbits/vec';

export interface Piece {
  kind: string;
  /** World in whose (not turning) frame it is written. */ frame: string;
  t0: number; t1: number;
  /** For people: "Coast to Vesper". */ name?: string;
}
/** Free fall. */
export interface Coast extends Piece { kind: 'coast'; path: Elements }
/** A change of speed over a while: leaves one conic, ends on another. They cross at `at`, where a kick would have been. */
export interface Burn extends Piece { kind: 'burn'; before: Elements; after: Elements; at: number; /** m/s */ dv: number; by: 'engine' | 'air';
  /** What the two conics miss each other by at `at`, m, if the answer left a little: taken up smoothly. */ gap?: V3 }
/** Between a path and a place on turning ground: angles and height as fifth-order curves, so speed and push are smooth at both ends. */
export interface Ground extends Piece {
  kind: 'ground';
  /** Turning ground's frame: direction the way starts from, and the direction it leaves in. */ from: V3; ahead: V3;
  /** Each: value, speed, push at t0, then at t1. along and side in radians, up in m from the middle. */ along: Six; side: Six; up: Six;
}
export type Six = [number, number, number, number, number, number];
/** Reserved for fast-travel; fields beyond Piece are that job's to choose. */
export interface Thrust extends Piece { kind: 'thrust'; [more: string]: unknown }
export interface Warp extends Piece { kind: 'warp'; [more: string]: unknown }
export type AnyPiece = Coast | Burn | Ground | Thrust | Warp;

export type EventKind = 'leave' | 'burn' | 'turn' | 'closest' | 'sunrise' | 'sunset' | 'eclipse' | 'rings' | 'gap' | 'crescent' | 'rise' | 'aurora' | 'storm' | 'shadows'
  | 'enter' | 'exit' | 'air' | 'arrive' | 'land';
export interface JourneyEvent {
  kind: EventKind; t: number; /** Length, s of t. */ lasts: number;
  /** The world it happens at, and what else takes part. */ at: string; with?: string;
  /** Plain words: "The sun comes up over Vesper". */ says: string;
  /** 0 to 1: how much it is worth looking at. */ worth: number;
  /** Angle it fills, radians. */ size?: number;
}
/** How t runs with u: rates (s of t per s of u) at even steps of u, blended by cubic B-splines. Three smooth derivatives of t. */
export interface Pace { step: number; rates: number[] }
/** Where the ship's eye looks: attitudes in the root's axes at even steps of u, blended the same way. */
export interface Gaze { step: number; at: Quat[]; /** Height of the picture, radians, the same way. */ lens: number[] }
export interface Place { world: string; how: 'orbit' | 'ground' | 'pass' | 'point'; /** Lowest height, m. */ height?: number; lat?: number; lon?: number }
export interface Journey {
  version: 1;
  /** Which system: its address and world version, as the scene writes them. */ system: string;
  /** Moment of t = 0, written by clock.ts. */ start: string;
  from: Place; to: Place; via?: Place[];
  /** 'direct', 'scenic', 'slow', or a name from the catalogue. */ kind: string;
  /** true: worlds move on while you travel. held: they stand at `start`, for journeys whose length would change the sky. */ worlds: 'true' | 'held';
  /** Change of speed it needs, m/s, and the ship's budget (null: as much as you like). */ dv: number; budget: number | null;
  pieces: AnyPiece[]; events: JourneyEvent[];
  pace: Pace; gaze: Gaze;
}

export type Mover = (piece: never, t: number, sys: System) => State & { /** Clock aboard, s since t0, if it differs. */ aboard?: number };
const movers = new Map<string, Mover>();
export function mover<P extends Piece>(kind: string, f: (piece: P, t: number, sys: System) => ReturnType<Mover>) { movers.set(kind, f as unknown as Mover); }
/** Place and speed in the piece's own frame. */
export function along(p: Piece, t: number, sys: System): ReturnType<Mover> {
  const f = movers.get(p.kind); if (!f) throw new RangeError(`No way of moving called ${p.kind}`);
  return f(p as never, t, sys);
}
const drawn = new WeakMap<Elements, [V3, V3, V3]>();
/** An orbit's axes, kept with its elements. */
export function frameOf(o: Elements) { let a = drawn.get(o); if (!a) drawn.set(o, a = axes(o)); return a; }
mover<Coast>('coast', (p, t) => atTime(p.path, t, frameOf(p.path)));

/** Bump 140 x^3 (1-x)^3 and what it sums to once and twice: a push that starts and ends softly. */
const push = (x: number) => 140 * x * x * x * (1 - x) * (1 - x) * (1 - x);
const push1 = (x: number) => x * x * x * x * (35 + x * (-84 + x * (70 - 20 * x)));
const push2 = (x: number) => x * x * x * x * x * (7 + x * (-14 + x * (10 - 2.5 * x)));
/** The push of a burn at t, m/s2, and the change of speed done so far, m/s. */
export function thrust(p: Burn, t: number) { const T = p.t1 - p.t0, x = clamp((t - p.t0) / T, 0, 1); return { push: p.dv / T * push(x), done: p.dv * push1(x) }; }
mover<Burn>('burn', (p, t) => {
  // Both conics pass one place at `at`. Their gap over time from there, D, is smooth and starts as the kick itself, so
  // r = before + f D with f'' the bump: before the crossing f is small, after it f - (t - at) is.
  const T = p.t1 - p.t0, x = clamp((t - p.t0) / T, 0, 1), s = t - p.at, a = atTime(p.before, t, frameOf(p.before)), b = atTime(p.after, t, frameOf(p.after));
  const f = T * push2(x), f1 = push1(x), m: V3 = p.gap ?? [0, 0, 0], d = sub(sub(b.r, a.r), m), w = sub(b.v, a.v), k = ease(x), k1 = 30 * x * x * (1 - x) * (1 - x) / T;
  if (Math.abs(s) < 1e-4 * T) return { r: add(add(a.r, w, f), m, k), v: add(add(a.v, w, f1), m, k1) };
  const D = scale(d, 1 / s), D1 = scale(sub(w, D), 1 / s);
  return { r: add(add(a.r, D, f), m, k), v: add(add(add(a.v, D, f1), D1, f), m, k1) };
});
/** Fifth-order curve with value, speed and push given at both ends of a length T. */
export function curve(k: Six, T: number, t: number): [value: number, speed: number, push: number] {
  const [a, b, c, A, B, C] = k, x = t / T, d = A - a - b * T - c * T * T / 2, e = (B - b - c * T) * T, f = (C - c) * T * T;
  const p = 10 * d - 4 * e + f / 2, q = -15 * d + 7 * e - f, r = 6 * d - 3 * e + f / 2;
  return [a + t * (b + t * c / 2) + x * x * x * (p + x * (q + x * r)), b + c * t + x * x * (3 * p + x * (4 * q + 5 * r * x)) / T, c + x * (6 * p + x * (12 * q + 20 * r * x)) / (T * T)];
}
mover<Ground>('ground', (p, t, sys) => {
  const T = p.t1 - p.t0, s = clamp(t - p.t0, 0, T), [a, a1] = curve(p.along, T, s), [b, b1] = curve(p.side, T, s), [h, h1] = curve(p.up, T, s);
  const g = sys.ground(p.frame, t), turned = (v: V3): V3 => add(add(scale(g.x, v[0]), g.y, v[1]), g.z, v[2]);
  const X = turned(p.from), Y = turned(p.ahead), Z = cross(X, Y), ca = turnCos(a), sa = turnSin(a), cb = turnCos(b), sb = turnSin(b);
  const out = add(scale(add(scale(X, ca), Y, sa), cb), Z, sb), on = add(scale(X, -sa), Y, ca), over = add(scale(add(scale(X, ca), Y, sa), -sb), Z, cb);
  const v = add(add(scale(out, h1), on, h * cb * a1), over, h * b1);
  return { r: scale(out, h), v: add(v, cross(g.w, scale(out, h))) };
});

/** The piece that holds t. Ends: the first or the last. */
interface Flown<P extends Piece = Piece> { readonly pieces: readonly P[] }
export function pieceAt<P extends Piece>(j: Flown<P>, t: number): P {
  let a = 0, b = j.pieces.length - 1;
  while (a < b) { const m = (a + b) >> 1; if (t < j.pieces[m]!.t1) b = m; else a = m + 1; }
  return j.pieces[a]!;
}
/** Where the traveller is at t: in the frame of its piece. */
export function stateAt(j: Flown, t: number, sys: System) { const p = pieceAt(j, t); return { frame: p.frame, ...along(p, t, sys) }; }
/** The same, seen from the middle of any world. */
export function seenFrom(j: Flown, world: string, t: number, sys: System): State {
  const s = stateAt(j, t, sys), o = sys.from(world, s.frame, t); return { r: add(o.r, s.r), v: add(o.v, s.v) };
}
export const span = (j: Flown): [number, number] => [j.pieces[0]!.t0, j.pieces[j.pieces.length - 1]!.t1];
/** Largest jumps in place (m) and speed (m/s) where pieces join, and where. */
export function seams(j: Pick<Journey, 'pieces'>, sys: System) {
  let place = 0, speed = 0, worst = 0;
  for (let i = 1; i < j.pieces.length; i++) {
    const a = j.pieces[i - 1]!, b = j.pieces[i]!, t = b.t0, x = along(a, t, sys), y = along(b, t, sys), o = sys.from(a.frame, b.frame, t);
    const d = len(sub(add(o.r, y.r), x.r)), w = len(sub(add(o.v, y.v), x.v));
    if (d > place) { place = d; worst = i; } speed = Math.max(speed, w);
  }
  return { place, speed, worst };
}

/** The four weights of a cubic B-spline at x in 0 to 1. */
const weights = (x: number): [number, number, number, number] => [(1 - x) * (1 - x) * (1 - x) / 6, (4 + x * x * (3 * x - 6)) / 6, (1 + 3 * x * (1 + x * (1 - x))) / 6, x * x * x / 6];
/** Their sums from 0 to x. */
const sums = (x: number): [number, number, number, number] => { const y = 1 - x, x4 = x * x * x * x; return [(1 - y * y * y * y) / 24, (4 * x + 0.75 * x4 - 2 * x * x * x) / 6, (x + 1.5 * x * x + x * x * x - 0.75 * x4) / 6, x4 / 24]; };
const totals = new WeakMap<number[], Float64Array>();
/** Journey time at whole steps of the watch. */
function table(p: Pace, t0: number) {
  let T = totals.get(p.rates);
  if (!T) {
    const n = p.rates.length - 3, r = p.rates; T = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) T[i + 1] = T[i]! + p.step * (r[i]! + 11 * r[i + 1]! + 11 * r[i + 2]! + r[i + 3]!) / 24;
    totals.set(r, T);
  }
  return { T, t0 };
}
/** Seconds on the watch from start to end. */
export const watch = (j: Pick<Journey, 'pace'>) => (j.pace.rates.length - 3) * j.pace.step;
/** Journey time and rate (s of t per s of u) at watch time u. */
export function paceAt(j: Pick<Journey, 'pace' | 'pieces'>, u: number): { t: number; rate: number } {
  const p = j.pace, n = p.rates.length - 3, x = clamp(u / p.step, 0, n), i = Math.min(n - 1, Math.floor(x)), f = x - i, w = weights(f), s = sums(f), { T, t0 } = table(p, span(j)[0]);
  let t = t0 + T[i]!, rate = 0;
  for (let k = 0; k < 4; k++) { t += p.step * s[k]! * p.rates[i + k]!; rate += w[k]! * p.rates[i + k]!; }
  return { t, rate };
}
/** Watch time at which journey time t is reached. */
export function watchAt(j: Pick<Journey, 'pace' | 'pieces'>, t: number): number {
  let a = 0, b = watch(j);
  if (t <= paceAt(j, a).t) return a; if (t >= paceAt(j, b).t) return b;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (paceAt(j, m).t < t) a = m; else b = m; }
  return (a + b) / 2;
}
/** Attitude (root's axes) and picture height at watch time u. */
export function gazeAt(g: Gaze, u: number): { q: Quat; lens: number } {
  const n = g.at.length - 3, x = clamp(u / g.step, 0, n), i = Math.min(n - 1, Math.floor(x)), w = weights(x - i), ref = g.at[i + 1]!, q: Quat = [0, 0, 0, 0]; let lens = 0;
  for (let k = 0; k < 4; k++) { const a = g.at[i + k]!, s = w[k]! * (qdot(a, ref) < 0 ? -1 : 1); for (let c = 0; c < 4; c++) q[c]! += s * a[c]!; lens += w[k]! * g.lens[i + k]!; }
  return { q: qunit(q), lens };
}
/** The universe's moment at journey time t. */
export const momentAt = (j: Pick<Journey, 'start' | 'worlds'>, t: number): Moment => j.worlds === 'held' ? read(j.start) : moment(read(j.start) + steps(t));
/** Speed towards or away along the line of sight, a small help for overlays. */
export const closing = (s: State) => dot(s.v, unit(s.r));
