import { fromSpherical, precession } from '../../../core/physics/frames/sky';
import { sphericalSeriesAt } from '../../../core/physics/orbits/spherical-series';
import { kilometresToMetres } from '../../../core/units';
import { centuriesSinceJ2000, J2000_TO_ZERO_TT_S, JULIAN_CENTURY_S } from '../../time/julian';
import { BoundedMap } from '../../../core/memory/cache';
import { axes } from '../../../core/physics/orbits/conic';
import { along, eccentricAnomaly } from '../../../core/physics/orbits/ellipse';
import { add, cross, dot, len, scale, TAU, unit } from '../../../core/math/vec';
import { broken } from '../../../core/result';
import { phase, rate, seconds, type Moment, type Rate } from '../../time/clock';
import { turn } from '../../../core/math/det';
import { bodyOf, massOf, pairOf, periodOf, type Body, type Orbit, type StarSystem, type Vector3 } from '../record';

const share = (x: number) => x - Math.floor(x);

const rates = new WeakMap<StarSystem, Map<string, Rate>>();
export function rateOf(s: StarSystem, id: string): Rate {
  let m = rates.get(s);
  if (!m) rates.set(s, m = new Map());
  let r = m.get(id);
  if (r === undefined) m.set(id, r = rate(periodOf(s, id)));
  return r;
}
export const phaseOf = (s: StarSystem, id: string, o: Orbit, t: Moment) => share(phase(t, rateOf(s, id)) + o.phase);

export function orbitAt(orbit: Orbit, t: Moment): Orbit {
  const drift = orbit.secular;
  if (!drift) return orbit;
  // source: OURS, size and shape are followed only through the years of the fit; the turning of the ellipse goes on, as the mean motion was fitted beside it
  const asked = seconds(t) / JULIAN_CENTURY_S, centuries = Math.max(drift.fromCentury, Math.min(drift.toCentury, asked));
  return { ...orbit, a: orbit.a + drift.aMPerCentury * centuries, e: orbit.e + drift.ePerCentury * centuries,
    inc: orbit.inc + drift.incRadPerCentury * centuries, node: orbit.node + drift.nodeRadPerCentury * asked,
    peri: orbit.peri + drift.periRadPerCentury * asked };
}

export function relativePlace(s: StarSystem, id: string, about: string, orbit: Orbit, t: Moment): Vector3 {
  if (orbit.series) {
    const centuries = centuriesSinceJ2000(t);
    const drift = orbit.secular;
    const epoch = J2000_TO_ZERO_TT_S / JULIAN_CENTURY_S;
    const amplitudeCenturies = drift ? Math.max(drift.fromCentury + epoch, Math.min(drift.toCentury + epoch, centuries)) : centuries;
    const { lonDeg, latDeg, distance } = sphericalSeriesAt(orbit.series, centuries, amplitudeCenturies);
    const [x, y, z] = fromSpherical(lonDeg - precession(centuries), latDeg);
    const [p, q, normal] = orbitAxes(s, about, { inc: 0, node: 0, peri: 0, frame: orbit.frame });
    return scale(add(add(scale(p, x), q, y), normal, z), kilometresToMetres(distance));
  }
  const dated = orbitAt(orbit, t);
  return along(dated, eccentricAnomaly(phaseOf(s, id, orbit, t), dated.e), orbitAxes(s, about, dated));
}

export function worldReflex(s: StarSystem, t: Moment): Map<string, Vector3> {
  const groups = new Map<string, { momentKgM: Vector3; massKg: number }>();
  for (const twin of s.bodies) {
    if (!twin.twin || !twin.about || !twin.orbit) continue;
    const primary = bodyOf(s, twin.about);
    if (!primary?.about || !primary.orbit) continue;
    const relativeM = relativePlace(s, twin.id, primary.id, twin.orbit, t);
    const group = groups.get(primary.id) ?? { momentKgM: [0, 0, 0], massKg: primary.mass };
    groups.set(primary.id, { momentKgM: add(group.momentKgM, relativeM, twin.mass), massKg: group.massKg + twin.mass });
  }
  // source: the centre of mass is the mass-weighted average of the positions
  return new Map(Array.from(groups, ([id, group]) => [id, scale(group.momentKgM, -1 / group.massKg)]));
}

// source: 1,256 districts of one page of ground asked for the tide of one moment each, a seventh of their time went into the same places of the same worlds
const placed = new WeakMap<StarSystem, BoundedMap<Moment, ReadonlyMap<string, Vector3>>>();
const MOMENTS_KEPT = 8;
export function places(s: StarSystem, t: Moment): ReadonlyMap<string, Vector3> {
  let kept = placed.get(s);
  if (!kept) placed.set(s, kept = new BoundedMap(MOMENTS_KEPT));
  return kept.getOrMake(t, () => placesAt(s, t));
}
function placesAt(s: StarSystem, t: Moment): Map<string, Vector3> {
  const out = new Map<string, Vector3>(), inPair = new Map(s.pairs.flatMap(p => p.members.map(m => [m, p] as const)));
  const reflex = worldReflex(s, t);
  const find = (id: string, deep = 0): Vector3 => {
    const had = out.get(id);
    if (had) return had;
    if (deep > 32) broken('A star system that goes round itself', RangeError);
    const own = bodyOf(s, id), pair = pairOf(s, id), of = inPair.get(id);
    let at: Vector3 = [0, 0, 0];
    if (of) {
      const [a, b] = of.members, ma = massOf(s, a), mb = massOf(s, b), way = along(of.orbit, eccentricAnomaly(phaseOf(s, of.id, of.orbit, t), of.orbit.e));
      at = add(find(of.id, deep + 1), way, id === a ? -mb / (ma + mb) : ma / (ma + mb));
    } else {
      const about = own?.about ?? pair?.about, o = own?.orbit;
      if (about) at = o ? add(find(about, deep + 1), relativePlace(s, id, about, o, t)) : find(about, deep + 1);
    }
    const shift = reflex.get(id);
    if (shift) at = add(at, shift);
    out.set(id, at);
    return at;
  };
  for (const p of s.pairs) find(p.id);
  for (const b of s.bodies) find(b.id);
  return out;
}

const mix = (a: Vector3, x: number, b: Vector3, y: number): Vector3 => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
const direction = (v: Vector3) => unit(v, len(v));
const LEVEL = { inc: 0, node: 0, peri: 0 };
export function orbitAxes(s: StarSystem, about: string | null, o: Pick<Orbit, 'inc' | 'node' | 'peri' | 'frame'>): [Vector3, Vector3, Vector3] {
  const own = axes(o), host = about ? bodyOf(s, about) : undefined;
  if (o.frame === 'system' || !host || host.kind === 'star') return own;
  const [x, y, z] = equator(s, host);
  return own.map(v => add(mix(x, v[0], y, v[1]), z, v[2])) as [Vector3, Vector3, Vector3];
}
export function equator(s: StarSystem, b: Pick<Body, 'about' | 'orbit' | 'tilt' | 'lean'>): [Vector3, Vector3, Vector3] {
  const [p, q, z] = orbitAxes(s, b.about, b.orbit ?? LEVEL), { s: st, c: ct } = turn(b.tilt / TAU), { s: sl, c: cl } = turn(b.lean / TAU);
  const pole = direction(add(mix(p, st * cl, q, st * sl), z, ct));
  const x = ct === 0 && sl === 0 ? mix(p, 0, z, -st) : direction(add(p, pole, -dot(p, pole)));
  return [x, cross(pole, x), pole];
}
export const poleOf = (s: StarSystem, b: Body): Vector3 => equator(s, b)[2];
export function turnOf(s: StarSystem, b: Body, t: Moment): [Vector3, Vector3, Vector3] {
  const [x, y, pole] = equator(s, b), locked = b.locked && b.turnWithOrbit !== false && b.orbit;
  const a = TAU * (locked ? phaseOf(s, b.id, b.orbit!, t) + .5 : phase(t, rate(b.day)) + b.turn), { s: sa, c: ca } = turn(a / TAU);
  return [mix(x, ca, y, sa), mix(y, ca, x, -sa), pole];
}

export function path(s: StarSystem, about: string | null, o: Orbit, points = 96, start = 0): Vector3[] {
  const a = orbitAxes(s, about, o);
  return Array.from({ length: points + 1 }, (_, i) => along(o, start + TAU * (i % points) / points, a));
}
