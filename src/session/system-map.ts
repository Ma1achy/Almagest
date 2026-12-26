import { outward } from '../engine/body/system';
import type { Moment } from '../universe/clock';
import { path, places } from '../universe/systems/orbit';
import { bodyOf, massOf, periodOf, type StarSystem, type V3 } from '../universe/systems/record';

export interface OrbitLine { id: string; name: string; kind: string; about: string; points: V3[]; days: number }
export interface SystemMap {
  orbits: OrbitLine[];
  belts: { id: string; name: string; edges: [V3[], V3[]] }[];
  bodies: { id: string; name: string; kind: string; make: string; at: V3; radius: number; about: string | null }[];
}

export function systemMap(s: StarSystem, moment: Moment): SystemMap {
  const flip = outward(s), where = places(s, moment);
  const at = (id: string) => flip(where.get(id)!);
  const from = (id: string | null, points: V3[]) => {
    const centre: V3 = id ? at(id) : [0, 0, 0];
    return points.map(q => {
      const v = flip(q);
      return [v[0] + centre[0], v[1] + centre[1], v[2] + centre[2]] as V3;
    });
  };
  const orbits: OrbitLine[] = s.bodies.filter(b => b.orbit).map(b => ({
    id: b.id, name: b.name, kind: b.kind, about: b.about!,
    points: from(b.about, path(s, b.about, b.orbit!, b.orbit!.e > .7 ? 192 : 96)),
    days: periodOf(s, b.id) / 86400,
  }));
  for (const p of s.pairs) for (const [k, m] of p.members.entries()) {
    // source: binary barycentre, the other mass over the total mass
    const whole = p.members.map(x => massOf(s, x));
    const part = (k ? whole[0]! : -whole[1]!) / (whole[0]! + whole[1]!);
    orbits.push({
      id: m, name: bodyOf(s, m)?.name ?? `Stars ${[...m].join(' and ')}`, kind: 'star', about: p.id,
      points: from(p.id, path(s, null, p.orbit).map(v => [v[0] * part, v[1] * part, v[2] * part])),
      days: periodOf(s, p.id) / 86400,
    });
  }
  const belts = s.belts.map(b => ({
    id: b.id, name: b.name,
    edges: [b.inner, b.outer].map(a => from(b.about,
      path(s, b.about, { a, e: 0, inc: b.inc, node: b.node, peri: 0, phase: 0 }))) as [V3[], V3[]],
  }));
  const bodies = s.bodies.map(b => ({
    id: b.id, name: b.name, kind: b.kind, make: b.make, at: at(b.id), radius: b.radius, about: b.about,
  }));
  return { orbits, belts, bodies };
}
