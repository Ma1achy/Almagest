import { roundsOf, type Round } from '../craft/round';
import type { Place } from '../engine/kind';
import { roundOf } from '../engine/way';
import { onOrbit } from '../made/orbit';
import { outward } from '../photometric/body/system';
import type { Moment } from '../universe/clock';
import { along, anomaly, orbitAxes, path, phaseOf, places } from '../universe/systems/orbit';
import { bodyOf, massOf, periodOf, type Body, type Orbit, type StarSystem, type V3 } from '../universe/systems/record';

export type MapKind = Body['kind'] | 'ship';
export interface MapShip {
  id: string; craft: 'space-station' | 'space-ship'; about: string;
  heightM: number; at: V3; seed: number; label: string; round: Round; place: Place;
}
export interface OrbitLine {
  id: string; name: string; kind: MapKind; about: string; days: number;
  points: V3[]; at: (turn: number) => V3;
}
export interface SystemMap {
  orbits: OrbitLine[];
  belts: { id: string; name: string; edges: [V3[], V3[]] }[];
  bodies: { id: string; name: string; kind: string; make: string; at: V3; radius: number; about: string | null }[];
  ships: MapShip[];
}

export const shipId = (bodyId: string, index: number) => 'ship:' + bodyId + ':' + index;

export function systemMap(s: StarSystem, now: Moment): SystemMap {
  const flip = outward(s), where = places(s, now), at = (id: string) => flip(where.get(id)!);
  const orbits: OrbitLine[] = [], ships: MapShip[] = [];
  function orbit(id: string, name: string, kind: MapKind, about: string, o: Orbit, turn: number, period: number, part = 1) {
    const centre = at(about), start = anomaly(turn, o.e), axes = orbitAxes(s, about, o);
    const point = (p: V3): V3 => {
      const v = flip(p);
      return [centre[0] + v[0] * part, centre[1] + v[1] * part, centre[2] + v[2] * part];
    };
    const points = path(s, about, o, o.e > .7 ? 192 : 96, start).map(point);
    orbits.push({ id, name, kind, about, points, days: period / 86400,
      at: u => point(along(o, start + 2 * Math.PI * u, axes)) });
    return points[0]!;
  }
  for (const b of s.bodies) {
    if (b.orbit && b.about) orbit(b.id, b.name, b.kind, b.about, b.orbit, phaseOf(s, b.id, b.orbit, now), periodOf(s, b.id));
    const list = roundsOf(s, b);
    for (const [i, r] of list.entries()) {
      const place = onOrbit(s, b.id, b.id, r, flip, r.kind === 'space-station' ? 'station' : 'ship');
      const { way } = place;
      if (way?.way !== 'orbit') throw Error('Expected an orbit');
      const same = list.filter(q => q.kind === r.kind);
      const label = (r.kind === 'space-station' ? 'station' : 'ship') + (same.length > 1 ? ' ' + (same.indexOf(r) + 1) : '');
      const id = shipId(b.id, i);
      const pos = orbit(id, b.name + ' ' + label, 'ship', b.id, { a: way.a, e: way.e, inc: r.incRad, node: r.node, peri: 0, phase: r.phase }, roundOf(way, now), way.periodS);
      ships.push({ id, craft: r.kind, about: b.id, heightM: r.heightM, at: pos, seed: r.seed, label, round: r, place });
    }
  }
  for (const p of s.pairs) {
    const [a, b] = p.members, ma = massOf(s, a), mb = massOf(s, b);
    for (const id of p.members) {
      const name = bodyOf(s, id)?.name ?? 'Stars ' + [...id].join(' and ');
      orbit(id, name, 'star', p.id, p.orbit, phaseOf(s, p.id, p.orbit, now), periodOf(s, p.id), (id === a ? -mb : ma) / (ma + mb));
    }
  }
  const belts = s.belts.map(b => {
    const c = at(b.about);
    const edge = (a: number) => path(s, b.about, { a, e: 0, inc: b.inc, node: b.node, peri: 0, phase: 0 }).map(q => {
      const p = flip(q);
      return [p[0] + c[0], p[1] + c[1], p[2] + c[2]] as V3;
    });
    return { id: b.id, name: b.name, edges: [edge(b.inner), edge(b.outer)] as [V3[], V3[]] };
  });
  return { orbits, belts, bodies: s.bodies.map(b => ({ id: b.id, name: b.name, kind: b.kind, make: b.make, at: at(b.id), radius: b.radius, about: b.about })), ships };
}
