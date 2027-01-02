import { sunFluxWm2 } from '../../../engine/simulate/worlds/grown';
import { succeeded, type Result } from '../../../core/result';
import type { AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { birthDiscGrainMix, systemAt } from '../../../universe/births/face';
import type { SystemAtMoment } from '../../../universe/births/gives';
import { AU, periodOf, massOf } from '../../../universe/systems/record';
import { room } from '../../../universe/systems/orbits/stable';
import { entries, log, share, type Field, type FieldValue, type Sample } from '../../field.ts';
import type { FieldSite } from '../site';

const system = entries('system', 'system', 'one system', 'one record', 'formSystem → orbits and search');
const lane = entries('system', 'orbit', 'one orbit', 'one record', 'planetChances and room → planet formation');
const belt = entries('system', 'belt', 'one belt', 'one record', 'belts → small worlds');
const light = entries('system', 'space', 'outside the star', 'one inverse square', 'sunFluxWm2 → sunOver');
const chances = (s: FieldSite) => s.birth.hosts.get(s.orbitHost()!);
const band = (s: FieldSite) => s.system()!.belts.find(b => b.id === s.address.belt);
const distanceM = (s: FieldSite) => {
  if (!s.point.systemM || !s.sun()) return;
  const centre = s.where()!.get(s.sun()!.id)!;
  return Math.hypot(...s.point.systemM.map((x, i) => x - centre[i]!));
};
const grainMixAtSite = (s: FieldSite) => {
  const sys = s.system();
  const hostId = s.orbitHost() ?? sys?.bodies[0]?.id;
  const model = hostId ? sys?.discs?.[hostId] : undefined;
  if (!model) return undefined;
  const dM = distanceM(s);
  const rAu = dM !== undefined && dM > 0 ? dM / AU : model.waterLineAu;
  return birthDiscGrainMix(model, rAu);
};
const birthSnapshotAtSite = (s: FieldSite) => {
  const sys = s.system();
  if (!sys) return undefined;
  const res = systemAt({ kind: 'spec', spec: sys.spec, how: s.address.how }, s.time);
  return res.ok ? res.value : undefined;
};
function birthField(key: string, name: string, unit: string, valueOf: (snapshot: SystemAtMoment) => FieldValue, reads: string[]): Field {
  const field = system('generation', key, name, unit, site => {
    const snapshot = birthSnapshotAtSite(site);
    return snapshot && valueOf(snapshot);
  }, reads);
  return {
    ...field,
    faces: ['births'],
    async from(asked: PlaceAsked, take: Take): Promise<Result<Sample, AnswerFault>> {
      const births = await take('births');
      if (!births.ok) return births;
      const found = await births.value.of(asked);
      return found.ok ? succeeded(() => valueOf(found.value)) : found;
    },
  };
}
export const systemFields = [
  system('physics', 'age', 'System age', 'Gyr', s => s.system()!.spec.age),
  system('chemistry', 'metals', 'Metals used to form planets', 'dex', s => s.system()!.spec.metals, ['star.metals']),
  system('generation', 'companion', 'Chance of companion stars before settling', 'share', s => s.birth.companion, [], share),
  system('generation', 'crowd', 'Birth crowding', '¼ dex above 0.001 stars/pc³', s => s.system()!.spec.crowd),
  ...(['star', 'planet', 'moon', 'dwarf', 'comet'] as const).map(kind =>
    system('generation', kind, 'Number of ' + (kind === 'dwarf' ? 'small worlds' : kind + 's'), 'count',
      s => s.system()!.bodies.filter(b => b.kind === kind).length)),
  system('generation', 'rings', 'Ring systems', 'count', s => s.system()!.bodies.filter(b => b.ring).length),
  system('generation', 'belts', 'Belts', 'count', s => s.system()!.belts.length),
  birthField('birthStage', 'Formation stage at clock moment', 'kind', snapshot => snapshot.stage, ['system.age']),
  birthField('ejected', 'Worlds thrown out during settling', 'count',
    snapshot => snapshot.thrownOut.filter(w => w.stateAtMoment === 'ejected').length, ['system.age']),
  birthField('trojans', 'Co-orbital Trojan companions', 'count', snapshot => snapshot.company.trojans.length, ['system.planet']),
  belt('chemistry', 'ice', 'Ice in the belt', 'share', s => band(s)?.ice, [], share),
  belt('physics', 'beltMass', 'Belt mass', 'kg', s => band(s)?.mass, [], log),
  light('physics', 'distance', 'Distance from selected sun', 'm', distanceM, [], log),
  light('physics', 'flux', 'Light from selected sun', 'W/m²', s => {
    const d = distanceM(s), sun = s.sun();
    return sun && d !== undefined && d >= sun.radius ? sunFluxWm2(sun, d) : null;
  }, ['system.distance', 'star.temperature', 'star.radius'], log),
  lane('physics', 'host', 'Mass orbited', 'kg', s => massOf(s.system()!, s.orbitHost()!), [], log),
  lane('physics', 'axis', 'Orbit size', 'm', s => s.body()?.orbit?.a, [], log),
  lane('physics', 'eccentricity', 'Orbit eccentricity', 'ratio', s => s.body()?.orbit?.e, [], share),
  lane('physics', 'period', 'Orbital period', 's', s => s.body()?.orbit && periodOf(s.system()!, s.body()!.id),
    ['system.axis', 'system.host', 'planet.mass'], log),
  ...['x', 'y', 'z'].map((axis, i) => lane('physics', axis, 'Position along ' + axis, 'm',
    s => s.body() && s.where()!.get(s.body()!.id)![i], ['system.axis', 'system.period', 'system.eccentricity'])),
  lane('generation', 'inner', 'Inner limit from stars', 'm', s => room(s.system()!, s.orbitHost()!)[0], [], log),
  lane('generation', 'outer', 'Outer limit from companion', 'm', s => {
    const limit = room(s.system()!, s.orbitHost()!)[1];
    return limit === Infinity ? null : limit;
  }, [], log),
  lane('generation', 'hot', 'Hot giant chance before settling', 'share', s => chances(s)?.hot, ['system.host', 'system.metals'], share),
  lane('generation', 'giant', 'Giant chance before settling', 'share', s => chances(s)?.giant, ['system.host', 'system.metals'], share),
  lane('generation', 'rocky', 'Rocky family chance if eligible', 'share', s => chances(s)?.rocky, ['system.host'], share),
  lane('generation', 'tight', 'Chance of a close family after giants', 'share', s => s.birth.tight.get(s.orbitHost()!),
    ['system.host', 'system.metals'], share),
  lane('generation', 'icyMean', 'Mean icy candidates before the count limit', 'count', s => chances(s)?.icyMean,
    ['system.host', 'system.metals']),
  lane('generation', 'iceEdge', 'Initial inner limit for icy planets', 'AU', s => chances(s)?.icyFromAu, ['system.waterLine']),
  {
    ...system('chemistry', 'grains', 'Grain species and sizes', 'mm', s => grainMixAtSite(s)?.profile.maxGrainRadiusMm,
      ['system.waterLine', 'system.discDensity', 'system.metals'], log),
    mix: (s: FieldSite) => {
      const g = grainMixAtSite(s);
      return g && { names: g.names, share: g.share };
    },
  },
];
