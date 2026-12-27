/**
 * Where everything of a star system is at a moment: closed forms of the clock (docs/clock.md), with no steps and no memory. Phases are taken in
 * whole numbers, so a date a billion years off costs and rounds as much as today. Not in it: the small pulls of planets on one another and on their star.
 */
import { phase, rate, type Moment, type Rate } from '../../time/clock';
import * as det from '../../det';
import { bodyOf, massOf, pairOf, periodOf, type Body, type Orbit, type StarSystem, type V3 } from '../record';

const TAU = 2 * Math.PI, sc = { s: 0, c: 0 }, trig = (t: number): [number, number] => { det.turn(t / TAU, sc); return [sc.s, sc.c]; };
const share = (x: number) => x - Math.floor(x);

/** Eccentric anomaly from the share of the orbit done. Halving shares the work with Newton's steps, so that it ends in a fixed number of steps for every e under 1. */
export function anomaly(turn: number, e: number): number {
  let m = share(turn); const back = m > .5; if (back) m = 1 - m;
  const M = m * TAU;
  let lo = M, hi = Math.min(M + e, Math.PI), x = Math.min(hi, M + e * .85);
  for (let i = 0; i < 24; i++) {
    const [s, c] = trig(x), f = x - e * s - M;
    if (f > 0) hi = x; else lo = x;
    const next = x - f / (1 - e * c);
    const to = next >= lo && next <= hi ? next : (lo + hi) / 2;
    if (to === x) break;
    x = to;
  }
  return back ? TAU - x : x;
}
/** Towards the nearest point, a quarter turn on, and the pole. */
export function axes(o: Pick<Orbit, 'inc' | 'node' | 'peri'>): [V3, V3, V3] {
  const [sn, cn] = trig(o.node), [si, ci] = trig(o.inc), [sw, cw] = trig(o.peri);
  return [[cn * cw - sn * sw * ci, sn * cw + cn * sw * ci, sw * si], [-cn * sw - sn * cw * ci, -sn * sw + cn * cw * ci, cw * si], [sn * si, -cn * si, ci]];
}
/** The place on an orbit with these axes at an eccentric anomaly, from what is gone round, m. */
export function along(o: Orbit, x: number, [p, q]: readonly V3[] = axes(o)): V3 {
  const [s, c] = trig(x), u = o.a * (c - o.e), v = o.a * Math.sqrt(1 - o.e * o.e) * s;
  return [u * p![0] + v * q![0], u * p![1] + v * q![1], u * p![2] + v * q![2]];
}
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];

/** Periods do not change with time: they are kept with the system they belong to. */
const rates = new WeakMap<StarSystem, Map<string, Rate>>();
export function rateOf(s: StarSystem, id: string): Rate {
  let m = rates.get(s);
  if (!m) rates.set(s, m = new Map());
  let r = m.get(id);
  if (r === undefined) m.set(id, r = rate(periodOf(s, id)));
  return r;
}
/** What `id` has gone round of its orbit at `t`, 0 to 1. */
export const phaseOf = (s: StarSystem, id: string, o: Orbit, t: Moment) => share(phase(t, rateOf(s, id)) + o.phase);

/** Every body's and pair's place at `t`, m from the middle of the system. */
export function places(s: StarSystem, t: Moment): Map<string, V3> {
  const out = new Map<string, V3>(), inPair = new Map(s.pairs.flatMap(p => p.members.map(m => [m, p] as const)));
  const find = (id: string, deep = 0): V3 => {
    const had = out.get(id);
    if (had) return had;
    if (deep > 32) throw new RangeError('A star system that goes round itself');
    const own = bodyOf(s, id), pair = pairOf(s, id), of = inPair.get(id);
    let at: V3 = [0, 0, 0];
    if (of) {
      const [a, b] = of.members, ma = massOf(s, a), mb = massOf(s, b), way = along(of.orbit, anomaly(phaseOf(s, of.id, of.orbit, t), of.orbit.e));
      at = add(find(of.id, deep + 1), way, id === a ? -mb / (ma + mb) : ma / (ma + mb));
    } else {
      const about = own?.about ?? pair?.about, o = own?.orbit;
      if (about) at = o ? add(find(about, deep + 1), along(o, anomaly(phaseOf(s, id, o, t), o.e), orbitAxes(s, about, o))) : find(about, deep + 1);
    }
    out.set(id, at);
    return at;
  };
  for (const p of s.pairs) find(p.id);
  for (const b of s.bodies) find(b.id);
  return out;
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, x: number, b: V3, y: number): V3 => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
const unit = (v: V3): V3 => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const LEVEL = { inc: 0, node: 0, peri: 0 };
/** The axes of an orbit in the system: a moon's elements count from the equator of its planet, all others from the system's plane. */
export function orbitAxes(s: StarSystem, about: string | null, o: Pick<Orbit, 'inc' | 'node' | 'peri'>): [V3, V3, V3] {
  const own = axes(o), host = about ? bodyOf(s, about) : undefined;
  if (!host || host.kind === 'star') return own;
  const [x, y, z] = equator(s, host);
  return own.map(v => add(mix(x, v[0], y, v[1]), z, v[2])) as [V3, V3, V3];
}
/** Two directions on a body's equator that do not turn with it, and its pole: tilted against the pole of its orbit. */
export function equator(s: StarSystem, b: Body): [V3, V3, V3] {
  const [p, q, z] = orbitAxes(s, b.about, b.orbit ?? LEVEL), [st, ct] = trig(b.tilt), [sl, cl] = trig(b.lean);
  const pole = unit(add(mix(p, st * cl, q, st * sl), z, ct)), x = unit(add(p, pole, -(p[0] * pole[0] + p[1] * pole[1] + p[2] * pole[2])));
  return [x, cross(pole, x), pole];
}
export const poleOf = (s: StarSystem, b: Body): V3 => equator(s, b)[2];
/** The body's own axes at `t`: the first meridian on the equator, east of it, and the pole. A locked body keeps that meridian to what it goes round, but for the sway its oval orbit gives. */
export function turnOf(s: StarSystem, b: Body, t: Moment): [V3, V3, V3] {
  const [x, y, pole] = equator(s, b), locked = b.locked && b.orbit;
  // At the nearest point the parent stands against the first axis of the orbit.
  const a = TAU * (locked ? phaseOf(s, b.id, b.orbit!, t) + .5 : phase(t, rate(b.day)) + b.turn), [sa, ca] = trig(a);
  return [mix(x, ca, y, sa), mix(y, ca, x, -sa), pole];
}

/** The whole orbit as places round what it circles, evenly in the eccentric anomaly: closer together where it bends. `start`: the eccentric anomaly of the first place, which the last repeats. */
export function path(s: StarSystem, about: string | null, o: Orbit, points = 96, start = 0): V3[] {
  const a = orbitAxes(s, about, o);
  return Array.from({ length: points + 1 }, (_, i) => along(o, start + TAU * (i % points) / points, a));
}
