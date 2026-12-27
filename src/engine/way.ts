/**
 * Places that move: a function of the clock and of plain numbers in the item, worked out anew for each picture. No steps and no memory, so every moment can be
 * jumped to. Two of them: an ellipse, by the same law as the worlds' (universe/systems/orbits/orbit.ts), and a closed round over the land.
 */
import { phase, rate, type Moment, type Rate } from '../universe/time/clock';
import { along, anomaly, orbitAxes } from '../universe/systems/orbits/orbit';
import { kepler3, massOf, type Orbit, type StarSystem } from '../universe/systems/record';
import type { Place } from './kind';
import type { V3 } from '../core/matter/types';
import { inFrame, turnBy } from './level/stand';

/** `phase`: share of the round done at the clock's zero. */
interface Round { periodS: number; phase: number }
/** An ellipse round the place's offset. */
export interface OrbitWay extends Round {
  way: 'orbit';
  /** Half its long axis, m, and how far from a circle, 0 to under 1. */
  a: number; e: number;
  /** Unit vectors of the frame: towards the nearest point, and a quarter of the way on. `orbitWay` gives them. */
  near: V3; on: V3;
  /** What its axes keep to; `turn` counts from there. `world`: z away from what it goes round, x the way it goes. `push`: z the way it goes, x away from the world. `stars`: the frame. */
  keeps: 'world' | 'push' | 'stars';
}
/** A round over the land, on the thing's own axes as `turn` lays them at `offset`: z up, m. It goes smoothly through `knots`, x forward, and comes back to the first. */
export interface LandWay extends Round {
  way: 'land';
  knots: readonly V3[];
  /** Share of the round done at each knot, rising from 0; the last leads back to the first at 1. Two knots at one place: it stands, and turns there to where it goes next. */
  at: readonly number[];
}
export type Way = OrbitWay | LandWay;

/** A satellite's way in the frame of a body that does not turn with it: elements as a moon's, from the body's equator. `flip`: from the record's axes to the scene's (engine/worlds/system/index.ts, outward). */
export function orbitWay(s: StarSystem, about: string, o: Orbit, flip: (v: readonly number[]) => V3, keeps: OrbitWay['keeps'] = 'world'): OrbitWay {
  const [near, on] = orbitAxes(s, about, o);
  return { way: 'orbit', a: o.a, e: o.e, periodS: kepler3(o.a, massOf(s, about)), phase: o.phase, near: flip(near), on: flip(on), keeps };
}

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rates = new WeakMap<Way, Rate>();
/** Share of its round done at a moment, 0 to 1. */
export function roundOf(w: Way, t: Moment): number {
  let r = rates.get(w);
  if (r === undefined) rates.set(w, r = rate(w.periodS));
  const x = phase(t, r) + w.phase;
  return x - Math.floor(x);
}

interface Leg { from: number; long: number; a: V3; b: V3; /** Speed at both ends times the leg's length in time. */ u: V3; v: V3; /** Heading at both ends of a stand. */ in: number; out: number; stands: boolean }
const legs = new WeakMap<LandWay, Leg[]>();
const length = (v: V3) => Math.hypot(...v), heading = (v: V3) => Math.atan2(v[1], v[0]);
function legsOf(w: LandWay): Leg[] {
  const had = legs.get(w);
  if (had) return had;
  const n = w.knots.length, K = (i: number) => w.knots[(i + n) % n]!, T = (i: number) => w.at[(i + n) % n]! + Math.floor(i / n);
  if (n < 2 || w.at.length !== n || w.at[0] !== 0 || w.at.some((x, i) => !(x < (w.at[i + 1] ?? 1)))) throw new RangeError('A way over land needs two knots or more, each later than the one before, from 0 to under 1');
  const still = (i: number) => length(add(K(i + 1), K(i), -1)) < 1e-6;
  if (w.knots.every((_, i) => still(i))) throw new RangeError('A way that goes nowhere');
  const speed = (i: number): V3 => { if (still(i - 1) || still(i)) return [0, 0, 0]; const d = add(K(i + 1), K(i - 1), -1), s = T(i + 1) - T(i - 1); return [d[0] / s, d[1] / s, d[2] / s]; };
  const out = w.knots.map((_, i): Leg => { const long = T(i + 1) - T(i), m = (v: V3): V3 => [v[0] * long, v[1] * long, v[2] * long]; return { from: T(i), long, a: K(i), b: K(i + 1), u: m(speed(i)), v: m(speed(i + 1)), in: 0, out: 0, stands: still(i) }; });
  // Where a leg begins or ends at rest it is headed as its curve is just beside that end.
  const ends = (l: Leg): [number, number] => { const d = add(l.b, l.a, -1), d3: V3 = [3 * d[0], 3 * d[1], 3 * d[2]]; return [length(l.u) ? heading(l.u) : heading(add(d3, l.v, -1)), length(l.v) ? heading(l.v) : heading(add(d3, l.u, -1))]; };
  out.forEach((l, i) => {
    if (!l.stands) return;
    let p = i; while (out[(p + n) % n]!.stands) p--;
    let q = i; while (out[q % n]!.stands) q++;
    // Of several stands in a row the last one turns.
    l.in = ends(out[(p + n) % n]!)[1]; l.out = out[(i + 1) % n]!.stands ? l.in : ends(out[q % n]!)[0];
  });
  legs.set(w, out);
  return out;
}
/** Where it is on the axes of its place, m; which way it is headed from x, radians; how fast, m/s. What its legs do is the kind's (Kind.time), by the same numbers. */
export function onLand(w: LandWay, t: Moment): { at: V3; heading: number; speed: number } {
  const all = legsOf(w), x = roundOf(w, t);
  let i = all.length - 1; while (all[i]!.from > x) i--;
  const l = all[i]!, s = Math.min((x - l.from) / l.long, 1);
  if (l.stands) { const turn = l.out - l.in, near = turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI)); return { at: l.a, heading: l.in + near * s * s * (3 - 2 * s), speed: 0 }; }
  const s2 = s * s, s3 = s2 * s, h = [2 * s3 - 3 * s2 + 1, s3 - 2 * s2 + s, 3 * s2 - 2 * s3, s3 - s2], g = [6 * (s2 - s), 3 * s2 - 4 * s + 1, 6 * (s - s2), 3 * s2 - 2 * s];
  const of = (k: readonly number[]) => [l.a, l.u, l.b, l.v].reduce((a, v, j) => add(a, v, k[j]!), [0, 0, 0] as V3), v = of(g), fast = length(v);
  // At rest its speed says no direction: a hair further on it does.
  const face = fast > 1e-9 * length(add(l.b, l.a, -1)) ? v : s < .5 ? add(add(l.b, l.a, -1), l.v, -1 / 3) : add(add(l.b, l.a, -1), l.u, -1 / 3);
  return { at: of(h), heading: heading(face), speed: fast / (l.long * w.periodS) };
}

/** A place as it is at a moment: its offset in the frame's unit, and its axes on the frame's. `metres`: of that unit. */
export function placeAt(p: Place, t: Moment, metres: number): { offset: V3; own: [V3, V3, V3] } {
  const w = p.way, each = (f: (v: V3) => V3): [V3, V3, V3] => [f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])], lies = (v: V3) => inFrame(p.turn, v);
  if (!w) return { offset: p.offset, own: each(lies) };
  if (w.way === 'land') {
    const { at, heading: h } = onLand(w, t), c = Math.cos(h), s = Math.sin(h);
    return { offset: add(p.offset, lies(at), 1 / metres), own: [lies([c, s, 0]), lies([-s, c, 0]), lies([0, 0, 1])] };
  }
  const x = anomaly(roundOf(w, t), w.e), at = along({ a: w.a, e: w.e, inc: 0, node: 0, peri: 0, phase: 0 }, x, [[...w.near], [...w.on]]) as V3, offset = add(p.offset, at, 1 / metres);
  if (w.keeps === 'stars') return { offset, own: each(lies) };
  const go = add([w.near[0] * -Math.sin(x), w.near[1] * -Math.sin(x), w.near[2] * -Math.sin(x)], w.on, Math.sqrt(1 - w.e * w.e) * Math.cos(x));
  const [fixed, free] = w.keeps === 'world' ? [unit(at), go] : [unit(go), at], beside = unit(add(free, fixed, -dot(free, fixed)));
  // z is `fixed` and x lies towards `beside`. The frame is left-handed: a thing's y is x across z there.
  const y = cross(beside, fixed);
  return { offset, own: each(v => { const q = turnBy(p.turn, v); return add(add([beside[0] * q[0], beside[1] * q[0], beside[2] * q[0]], y, q[1]), fixed, q[2]); }) };
}
