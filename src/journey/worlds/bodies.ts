import { gasScaleM, pressurePerDensityM2S2 } from '../../core/physics/matter/gas-scale';
import { atan2, log, pow } from '../../core/math/det';
import type { Moment } from '../../universe/time/clock';
import { bodyOf, gravity, isSmallBody, luminosity, massOf, periodOf, type Body, type Orbit as Way, type StarSystem } from '../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../core/physics/orbits/period';
import { equator, orbitAxes, relativePlace, worldReflex } from '../../universe/systems/orbits/orbit';
import { shapeMiddleM } from '../../makers/cosmos/small-bodies/population';
import { farthestRadiusM, figureOfBody } from '../../makers/cosmos/strange/of-body';
import { System, type Air, type Orbit, type World } from './system';
import { across, acos, add, clamp, cross, dot, TAU, type Vector3 } from '../../core/math/vec';

function elements(o: Way, [P, Q, N]: [Vector3, Vector3, Vector3], period: number): Orbit {
  const flat = Math.sqrt(N[0] * N[0] + N[1] * N[1]) < 1e-12, up = N[2] > 0;
  const node = flat ? 0 : atan2(N[0], -N[1]), peri = flat ? atan2(up ? P[1] : -P[1], P[0]) : atan2(P[2], Q[2]);
  return { a: o.a, e: o.e, inc: acos(clamp(N[2], -1, 1)), node, peri, turn: o.phase, period };
}
// source: OURS, where the common middle lies inside the heavier world, as that of the Earth and the Moon does, a ship flies about that world itself and the lighter one is its moon
const roundItself = (primary: Body, twin: Body) => twin.orbit!.a * twin.mass / (primary.mass + twin.mass) < primary.radius;
const dated = (s: StarSystem, id: string, about: string, o: Way): Pick<World, 'dated'> => o.series || o.secular ? { dated: { at: moment => relativePlace(s, id, about, o, moment), turnS: periodOf(s, id) } } : {};
const reach = (o: Way, m: number, M: number) => o.a * (1 - o.e) * pow(m / M, .4);
function airOf(b: Body): Air | undefined {
  const giant = b.make === 'giant' || b.make === 'neptune', pressure = giant ? 1e5 : b.air; if (b.kind === 'star' || !(pressure > 1)) return undefined;
  const molarKg = giant ? .0023 : b.make === 'sea' ? .029 : .044, temperatureK = Math.max(30, b.warmth);
  const scale = gasScaleM({ molarKg, temperatureK }, gravity(b)), density = pressure / pressurePerDensityM2S2(temperatureK, molarKg);
  return { density, scale, top: scale * Math.max(1, log(density / 1e-7)) };
}
export function worldsOf(s: StarSystem): World[] {
  const inPair = new Map(s.pairs.flatMap(p => p.members.map(m => [m, p] as const))), out: World[] = [];
  const twins = new Map(s.bodies.flatMap(twin => {
    const primary = twin.twin && twin.orbit && twin.about ? bodyOf(s, twin.about) : undefined;
    if (!primary?.about || !primary.orbit || roundItself(primary, twin)) return [];
    const middle = { id: primary.id + '+' + twin.id, primary, twin, orbit: twin.orbit!, massKg: primary.mass + twin.mass };
    return [[primary.id, middle], [twin.id, middle]] as const;
  }));
  const swayers = new Map(s.bodies.flatMap(twin => twin.twin && twin.about && !twins.has(twin.id) ? [[twin.about, twin] as const] : []));
  const place = (id: string, about: string | null, own: Way | null): Pick<World, 'parent' | 'orbit' | 'share' | 'reach' | 'dated'> => {
    const pair = twins.get(id);
    if (pair && about !== pair.primary.about) return { parent: pair.id, orbit: elements(pair.orbit, orbitAxes(s, pair.primary.id, pair.orbit), periodOf(s, pair.twin.id)), ...dated(s, pair.twin.id, pair.primary.id, pair.orbit),
      share: id === pair.twin.id ? pair.primary.mass / pair.massKg : -pair.twin.mass / pair.massKg, reach: reach(pair.orbit, massOf(s, id), pair.massKg) };
    const of = inPair.get(id), m = massOf(s, id), swayer = swayers.get(id);
    if (of) { const [a, b] = of.members, other = massOf(s, id === a ? b : a), all = m + other; return { parent: of.id, orbit: elements(of.orbit, orbitAxes(s, null, of.orbit), periodOf(s, of.id)), share: id === a ? -other / all : other / all, reach: reach(of.orbit, m, Math.max(m, other)) }; }
    if (about && own) return { parent: about, orbit: elements(own, orbitAxes(s, about, own), periodOf(s, id)), ...swayer ? { dated: { at: (moment: Moment) => add(relativePlace(s, id, about, own, moment), worldReflex(s, moment).get(id) ?? [0, 0, 0]), turnS: periodOf(s, swayer.id) } } : dated(s, id, about, own), reach: reach(own, m, massOf(s, about)) };
    return { parent: about, reach: Infinity };
  };
  for (const p of s.pairs) out.push({ id: p.id, name: '', kind: 'middle', ...place(p.id, p.about, null), mu: G * massOf(s, p.id), radius: 0, pole: orbitAxes(s, null, p.orbit)[2] });
  for (const { id, primary, orbit, massKg } of new Set(twins.values())) out.push({ id, name: '', kind: 'middle', radius: 0, mu: G * massKg,
    pole: orbitAxes(s, primary.id, orbit)[2], ...place(primary.id, primary.about, primary.orbit) });
  for (const b of s.bodies) {
    const [x, , pole] = equator(s, b), x0 = across(pole), from = atan2(dot(x, cross(pole, x0)), dot(x, x0)) / TAU, locked = b.locked && b.turnWithOrbit !== false && b.orbit, giant = b.make === 'giant' || b.make === 'neptune', air = airOf(b), figure = figureOfBody(s, b);
    out.push({ id: b.id, name: b.name, kind: b.kind === 'star' ? 'star' : b.kind === 'moon' ? 'moon' : giant ? 'giant' : 'planet', ...place(b.id, twins.get(b.id)?.id ?? b.about, b.orbit), mu: G * b.mass, radius: b.radius, pole,
      day: locked ? periodOf(s, b.id) : b.day, dayTurn: from + (locked ? b.orbit!.phase + .5 : b.turn), ...(air ? { air } : {}), ...(b.kind === 'star' ? { light: luminosity(b) } : giant ? {} : { relief: isSmallBody(b) ? farthestRadiusM(s, b) - b.radius : 9000 }),
      ...(figure ? { datum: figure } : {}), ...(b.kind !== 'star' && isSmallBody(b) ? { middle: shapeMiddleM(s, b) } : {}),
      ...(b.ring ? { rings: [{ name: 'Ring', inner: b.ring.inner, outer: b.ring.outer, tau: b.ring.depth }] } : {}) });
  }
  return out;
}
export const systemOf = (s: StarSystem, start: Moment) => new System(worldsOf(s), start);
export const rootOf = (sys: System) => [...sys.worlds.values()].find(w => w.parent === null)!.id;
