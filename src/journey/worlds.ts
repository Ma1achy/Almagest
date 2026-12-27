/** The star system one is in, handed to the travel code as the worlds it knows: the same ellipses, poles and clock (universe/systems/orbits/orbit.ts). */
import type { Moment } from '../universe/time/clock';
import { bodyOf, G, gravity, luminosity, massOf, periodOf, type Body, type Orbit as Way, type StarSystem } from '../universe/systems/record';
import { equator, orbitAxes } from '../universe/systems/orbits/orbit';
import { System, type Air, type Orbit, type World } from './system';
import { across, acos, atan2, clamp, cross, dot, TAU, type V3 } from './orbits/vec';

/** An orbit's elements from its axes in the system, whatever plane they were counted from. */
function elements(o: Way, [P, Q, N]: [V3, V3, V3], period: number): Orbit {
  const flat = Math.sqrt(N[0] * N[0] + N[1] * N[1]) < 1e-12, up = N[2] > 0;
  const node = flat ? 0 : atan2(N[0], -N[1]), peri = flat ? atan2(up ? P[1] : -P[1], P[0]) : atan2(P[2], Q[2]);
  return { a: o.a, e: o.e, inc: acos(clamp(N[2], -1, 1)), node, peri, turn: o.phase, period };
}
/** Laplace's reach of a small body's pull, at the nearest point of its orbit. */
const reach = (o: Way, m: number, M: number) => o.a * (1 - o.e) * Math.pow(m / M, .4);
/** Air of one warmth throughout. A giant has no ground, so its record has no pressure: one bar at its radius. */
function airOf(b: Body): Air | undefined {
  const giant = b.make === 'giant' || b.make === 'neptune', pressure = giant ? 1e5 : b.air; if (b.kind === 'star' || !(pressure > 1)) return undefined;
  const gas = 8.314 / (giant ? .0023 : b.make === 'sea' ? .029 : .044) * Math.max(30, b.warmth), scale = gas / gravity(b), density = pressure / gas;
  return { density, scale, top: scale * Math.max(1, Math.log(density / 1e-7)) };
}
export function worldsOf(s: StarSystem): World[] {
  const inPair = new Map(s.pairs.flatMap(p => p.members.map(m => [m, p] as const))), out: World[] = [];
  /** Where a body or a pair stands: with its other half round their middle, round what it circles, or at the root. */
  const place = (id: string, about: string | null, own: Way | null): Pick<World, 'parent' | 'orbit' | 'share' | 'reach'> => {
    const of = inPair.get(id), m = massOf(s, id);
    if (of) { const [a, b] = of.members, other = massOf(s, id === a ? b : a), all = m + other; return { parent: of.id, orbit: elements(of.orbit, orbitAxes(s, null, of.orbit), periodOf(s, of.id)), share: id === a ? -other / all : other / all, reach: reach(of.orbit, m, Math.max(m, other)) }; }
    if (about && own) return { parent: about, orbit: elements(own, orbitAxes(s, about, own), periodOf(s, id)), reach: reach(own, m, massOf(s, about)) };
    return { parent: about, reach: Infinity };
  };
  for (const p of s.pairs) out.push({ id: p.id, name: '', kind: 'middle', ...place(p.id, p.about, null), mu: G * massOf(s, p.id), radius: 0, pole: orbitAxes(s, null, p.orbit)[2] });
  for (const b of s.bodies) {
    const [x, , pole] = equator(s, b), x0 = across(pole), from = atan2(dot(x, cross(pole, x0)), dot(x, x0)) / TAU, locked = b.locked && b.orbit, giant = b.make === 'giant' || b.make === 'neptune', air = airOf(b);
    out.push({ id: b.id, name: b.name, kind: b.kind === 'star' ? 'star' : b.kind === 'moon' ? 'moon' : giant ? 'giant' : 'planet', ...place(b.id, b.about, b.orbit), mu: G * b.mass, radius: b.radius, pole,
      day: locked ? periodOf(s, b.id) : b.day, dayTurn: from + (locked ? b.orbit!.phase + .5 : b.turn), ...(air ? { air } : {}), ...(b.kind === 'star' ? { light: luminosity(b) } : giant ? {} : { relief: 9000 }),
      ...(b.ring ? { rings: [{ name: 'Ring', inner: b.ring.inner, outer: b.ring.outer, tau: b.ring.depth }] } : {}) });
  }
  return out;
}
/** Its root is the middle of the whole system: a lone star, or the outermost pair. */
export const systemOf = (s: StarSystem, start: Moment) => new System(worldsOf(s), start);
export const rootOf = (sys: System) => [...sys.worlds.values()].find(w => w.parent === null)!.id;
export const named = (s: StarSystem, id: string) => bodyOf(s, id)?.name ?? '';
