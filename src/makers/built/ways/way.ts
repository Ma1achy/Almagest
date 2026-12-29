import { broken } from '../../../core/result';
import { phase, rate, type Moment, type Rate } from '../../../universe/time/clock';
import { add, cross, dot, unit } from '../../../core/math/vec';
import { stateAtTurn } from '../../../core/physics/orbits/ellipse';
import { orbitAxes } from '../../../universe/systems/orbits/orbit';
import { kepler3 } from '../../../core/physics/orbits/period';
import { massOf, type Orbit, type StarSystem } from '../../../universe/systems/record';
import type { LandWay, OrbitWay, Place, Way } from '../../shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { inFrame, turnBy } from '../../../core/physics/frames/stand';

type UnitShare = number;
type Metres3 = Vector3;
type Radians = number;
type MetresPerSecond = number;

export function orbitWay(
  s: StarSystem,
  about: string,
  o: Orbit,
  flip: (v: readonly number[]) => Vector3,
  keeps: OrbitWay['keeps'] = 'world'
): OrbitWay {
  const [near, on] = orbitAxes(s, about, o);
  return {
    way: 'orbit',
    a: o.a,
    e: o.e,
    periodS: kepler3(o.a, massOf(s, about)),
    phase: o.phase,
    near: flip(near),
    on: flip(on),
    keeps,
  };
}

const rates = new WeakMap<Way, Rate>();

export function roundOf(w: Way, t: Moment): UnitShare {
  let r = rates.get(w);
  if (r === undefined) rates.set(w, r = rate(w.periodS));
  const x = phase(t, r) + w.phase;
  return x - Math.floor(x);
}

interface Leg {
  from: number;
  long: number;
  a: Vector3;
  b: Vector3;
  u: Vector3;
  v: Vector3;
  in: number;
  out: number;
  stands: boolean;
}
const legs = new WeakMap<LandWay, Leg[]>();
const length = (v: Vector3) => Math.hypot(...v);
const heading = (v: Vector3): Radians => Math.atan2(v[1], v[0]);

function legsOf(w: LandWay): Leg[] {
  const had = legs.get(w);
  if (had) return had;
  const n = w.knots.length;
  const knotAt = (i: number) => w.knots[(i + n) % n]!;
  const timeAt = (i: number) => w.at[(i + n) % n]! + Math.floor(i / n);
  if (n < 2 || w.at.length !== n || w.at[0] !== 0 || w.at.some((x, i) => !(x < (w.at[i + 1] ?? 1)))) {
    broken('A way over land needs two knots or more, each later than the one before, from 0 to under 1', RangeError);
  }
  const still = (i: number) => length(add(knotAt(i + 1), knotAt(i), -1)) < 1e-6;
  if (w.knots.every((_, i) => still(i))) broken('A way that goes nowhere', RangeError);
  const speed = (i: number): Vector3 => {
    if (still(i - 1) || still(i)) return [0, 0, 0];
    const d = add(knotAt(i + 1), knotAt(i - 1), -1);
    const s = timeAt(i + 1) - timeAt(i - 1);
    return [d[0] / s, d[1] / s, d[2] / s];
  };
  const out = w.knots.map((_, i): Leg => {
    const long = timeAt(i + 1) - timeAt(i);
    const scaled = (v: Vector3): Vector3 => [v[0] * long, v[1] * long, v[2] * long];
    return {
      from: timeAt(i),
      long,
      a: knotAt(i),
      b: knotAt(i + 1),
      u: scaled(speed(i)),
      v: scaled(speed(i + 1)),
      in: 0,
      out: 0,
      stands: still(i),
    };
  });
  const ends = (l: Leg): [Radians, Radians] => {
    const d = add(l.b, l.a, -1);
    const d3: Vector3 = [3 * d[0], 3 * d[1], 3 * d[2]];
    return [
      length(l.u) ? heading(l.u) : heading(add(d3, l.v, -1)),
      length(l.v) ? heading(l.v) : heading(add(d3, l.u, -1)),
    ];
  };
  out.forEach((l, i) => {
    if (!l.stands) return;
    let p = i;
    while (out[(p + n) % n]!.stands) p--;
    let q = i;
    while (out[q % n]!.stands) q++;
    l.in = ends(out[(p + n) % n]!)[1];
    l.out = out[(i + 1) % n]!.stands ? l.in : ends(out[q % n]!)[0];
  });
  legs.set(w, out);
  return out;
}

export function onLand(w: LandWay, t: Moment): { at: Metres3; heading: Radians; speed: MetresPerSecond } {
  const all = legsOf(w);
  const x = roundOf(w, t);
  let i = all.length - 1;
  while (all[i]!.from > x) i--;
  const l = all[i]!;
  const s = Math.min((x - l.from) / l.long, 1);
  if (l.stands) {
    const turn = l.out - l.in;
    const near = turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    return { at: l.a, heading: l.in + near * s * s * (3 - 2 * s), speed: 0 };
  }
  const s2 = s * s;
  const s3 = s2 * s;
  const h = [2 * s3 - 3 * s2 + 1, s3 - 2 * s2 + s, 3 * s2 - 2 * s3, s3 - s2];
  const g = [6 * (s2 - s), 3 * s2 - 4 * s + 1, 6 * (s - s2), 3 * s2 - 2 * s];
  const of = (k: readonly number[]) => [l.a, l.u, l.b, l.v].reduce((a, v, j) => add(a, v, k[j]!), [0, 0, 0] as Vector3);
  const v = of(g);
  const fast = length(v);
  const chord = add(l.b, l.a, -1);
  const face = fast > 1e-9 * length(chord)
    ? v
    : s < 0.5
      ? add(chord, l.v, -1 / 3)
      : add(chord, l.u, -1 / 3);
  return { at: of(h), heading: heading(face), speed: fast / (l.long * w.periodS) };
}

interface Standing { readonly offset: Vector3; readonly own: [Vector3, Vector3, Vector3] }
const still = new WeakMap<Place, Standing>();
export function placeAt(p: Place, t: Moment, metres: number): Standing {
  const w = p.way, known = w ? undefined : still.get(p);
  if (known) return known;
  const each = (f: (v: Vector3) => Vector3): [Vector3, Vector3, Vector3] => [f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])];
  const lies = (v: Vector3) => inFrame(p.turn, v);
  if (!w) {
    const at: Standing = { offset: p.offset, own: each(lies) };
    still.set(p, at);
    return at;
  }
  if (w.way === 'land') {
    const { at, heading: h } = onLand(w, t);
    const c = Math.cos(h);
    const s = Math.sin(h);
    return {
      offset: add(p.offset, lies(at), 1 / metres),
      own: [lies([c, s, 0]), lies([-s, c, 0]), lies([0, 0, 1])],
    };
  }
  const { r: at, v: go } = stateAtTurn(w, roundOf(w, t), w.periodS, [w.near, w.on]);
  const offset = add(p.offset, at, 1 / metres);
  if (w.keeps === 'stars') return { offset, own: each(lies) };
  const [fixed, free] = w.keeps === 'world' ? [unit(at), go] : [unit(go), at];
  const beside = unit(add(free, fixed, -dot(free, fixed)));
  const y = cross(beside, fixed);
  return {
    offset,
    own: each(v => {
      const q = turnBy(p.turn, v);
      return add(add([beside[0] * q[0], beside[1] * q[0], beside[2] * q[0]], y, q[1]), fixed, q[2]);
    }),
  };
}
