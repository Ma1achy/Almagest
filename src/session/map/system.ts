import { noteFault } from '../../core/workers/spawn';
import { broken } from '../../core/result';
import { roundsOf, type Round } from '../../makers/built/craft/round';
import type { Place } from '../../makers/shared/records/things';
import { roundOf } from '../../makers/built/ways/way';
import { onOrbit } from '../../makers/built/made/orbit';
import { outward } from '../../universe/systems/orbits/outward';
import type { Moment } from '../../universe/time/clock';
import { along, eccentricAnomaly } from '../../core/physics/orbits/ellipse';
import { orbitAt, orbitAxes, path, phaseOf, places } from '../../universe/systems/orbits/orbit';
import { bodyOf, massOf, periodOf, type Body, type Orbit, type StarSystem, type Vector3 } from '../../universe/systems/record';

export type MapKind = Body['kind'] | 'ship';
export interface MapShip {
  id: string; craft: 'space-station' | 'space-ship'; about: string;
  heightM: number; at: Vector3; seed: number; label: string; round: Round; place: Place;
}
export interface OrbitLine {
  id: string; name: string; kind: MapKind; about: string; days: number;
  points: Vector3[]; at: (turn: number) => Vector3;
}
export interface SystemMap {
  orbits: OrbitLine[];
  belts: { id: string; name: string; edges: [Vector3[], Vector3[]] }[];
  bodies: { id: string; name: string; kind: string; make: string; at: Vector3; radius: number; about: string | null }[];
  ships: MapShip[];
}

export const shipId = (bodyId: string, index: number) => 'ship:' + bodyId + ':' + index;

export function systemMap(s: StarSystem, moment: Moment, legacyCraft = true): SystemMap {
  const flip = outward(s), where = places(s, moment);
  const at = (id: string) => flip(where.get(id)!);
  const orbits: OrbitLine[] = [], ships: MapShip[] = [];
  function orbit(id: string, name: string, kind: MapKind, about: string, axesOf: string | null, o: Orbit, turn: number, period: number, part = 1) {
    const centre = at(about), start = eccentricAnomaly(turn, o.e), axes = orbitAxes(s, axesOf, o);
    const point = (p: Vector3): Vector3 => {
      const v = flip(p);
      return [centre[0] + v[0] * part, centre[1] + v[1] * part, centre[2] + v[2] * part];
    };
    const points = path(s, axesOf, o, o.e > .7 ? 192 : 96, start).map(point);
    orbits.push({ id, name, kind, about, points, days: period / 86400,
      at: u => point(along(o, start + 2 * Math.PI * u, axes)) });
    return points[0]!;
  }
  for (const b of s.bodies) {
    if (b.orbit && b.about) orbit(b.id, b.name, b.kind, b.about, b.about, orbitAt(b.orbit, moment), phaseOf(s, b.id, b.orbit, moment), periodOf(s, b.id));
    const list = legacyCraft ? roundsOf(s, b) : [];
    for (const [i, r] of list.entries()) {
      const place = onOrbit(s, b.id, b.id, r, flip, r.kind === 'space-station' ? 'station' : 'ship');
      if (!place.ok) { noteFault(`No body '${place.error.about}' to go round.`); continue; }
      const { way } = place.value;
      if (way?.way !== 'orbit') broken('Expected an orbit');
      const same = list.filter(q => q.kind === r.kind);
      const label = (r.kind === 'space-station' ? 'station' : 'ship') + (same.length > 1 ? ' ' + (same.indexOf(r) + 1) : '');
      const id = shipId(b.id, i);
      const pos = orbit(id, b.name + ' ' + label, 'ship', b.id, b.id, { a: way.a, e: way.e, inc: r.incRad, node: r.node, peri: 0, phase: r.phase }, roundOf(way, moment), way.periodS);
      ships.push({ id, craft: r.kind, about: b.id, heightM: r.heightM, at: pos, seed: r.seed, label, round: r, place: place.value });
    }
  }
  for (const p of s.pairs) for (const [k, m] of p.members.entries()) {
    // source: binary barycentre, the other mass over the total mass
    const whole = p.members.map(x => massOf(s, x));
    const part = (k ? whole[0]! : -whole[1]!) / (whole[0]! + whole[1]!);
    orbit(m, bodyOf(s, m)?.name ?? `Stars ${[...m].join(' and ')}`, 'star', p.id, null, p.orbit, phaseOf(s, p.id, p.orbit, moment), periodOf(s, p.id), part);
  }
  const belts = s.belts.map(b => {
    const c = at(b.about);
    const edge = (a: number) => path(s, b.about, { a, e: 0, inc: b.inc, node: b.node, peri: 0, phase: 0 }).map(q => {
      const v = flip(q);
      return [v[0] + c[0], v[1] + c[1], v[2] + c[2]] as Vector3;
    });
    return { id: b.id, name: b.name, edges: [edge(b.inner), edge(b.outer)] as [Vector3[], Vector3[]] };
  });
  const bodies = s.bodies.map(b => ({
    id: b.id, name: b.name, kind: b.kind, make: b.make, at: at(b.id), radius: b.radius, about: b.about,
  }));
  return { orbits, belts, bodies, ships };
}
