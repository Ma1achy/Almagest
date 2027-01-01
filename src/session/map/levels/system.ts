import { len } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import { systemReachM } from '../../../engine/simulate/worlds/system/reach';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import { luminosity, type StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { outward } from '../../../universe/systems/orbits/outward';
import type { Stand } from '../camera';
import type { MapPath } from '../gives';
import { systemMap } from '../system';
import type { Inside, PlaceNode } from '../tree';
import { worldNode } from './world';

export interface SystemHere {
  readonly record: StarSystem;
  readonly reachM: number;
  readonly axes: Stand;
}

export function bornHere(take: Take, moment: Moment, address: PlaceKey) {
  let born: Promise<Answer<SystemHere>> | undefined;
  return (): Promise<Answer<SystemHere>> => born ??= (async () => {
    const births = await take('births');
    if (!births.ok) return births;
    const answer = await births.value.of({ address, moment });
    if (!answer.ok) return answer;
    const record = answer.value.system, project = outward(record);
    return succeeded({ record, reachM: systemReachM(record), axes: [project([1, 0, 0]), project([0, -1, 0]), project([0, 0, 1])] as const });
  })();
}

export function starNode(take: Take, moment: Moment, address: PlaceKey, seen: { readonly name: string; readonly atM: Vec3; readonly brightness: number; readonly reachM: number; readonly radiusM: number }): PlaceNode {
  const here = bornHere(take, moment, address);
  let inside: Promise<Answer<Inside>> | undefined;
  const open = (): Promise<Answer<Inside>> => inside ??= systemInside(take, moment, address, here);
  return {
    address, kind: 'star system', ...seen,
    open,
    frame: here,
    async child(body) {
      const found = await open();
      if (!found.ok) return found;
      const node = found.value.nodes.find(node => node.address === body);
      return node ? succeeded(node) : failed({ kind: 'nothing-there', address: body, what: 'a world of this system' });
    },
  };
}

async function systemInside(take: Take, moment: Moment, address: PlaceKey, here: () => Promise<Answer<SystemHere>>): Promise<Answer<Inside>> {
  const born = await here();
  if (!born.ok) return born;
  const { record } = born.value, map = systemMap(record, moment, false), parts = placeParts(address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'a star system' });
  const { galaxy, star } = parts.value;
  const bodyKey = (body: string) => placeKey({ galaxy, star, body });
  const nodes = map.bodies.map((body, i): PlaceNode => worldNode(take, moment, record, body.id, {
    address: bodyKey(body.id), name: body.name, kind: body.kind, atM: body.at, radiusM: body.radius,
    brightness: body.kind === 'star' ? luminosity(record.bodies[i]!) : 0,
    reachM: Math.max(body.radius, ...record.bodies.filter(b => b.about === body.id).map(b => b.orbit?.a ?? 0)),
  }));
  const paths: MapPath[] = map.orbits.map(orbit => ({ address: bodyKey(orbit.id), pointsM: orbit.points }));
  for (const belt of map.belts) for (const edge of belt.edges) paths.push({ address: bodyKey(belt.id), pointsM: edge });
  const works = await take('works');
  const built = works.ok ? await works.value.of({ address, moment }) : works;
  if (built.ok) {
    const project = outward(record);
    for (const station of built.value.stations) {
      if (station.lifecycle.stage === 'not-yet-begun' || station.lifecycle.stage === 'fallen') continue;
      const { record: made, orbitState } = station, atM = project(orbitState.systemPositionM);
      nodes.push({ address: placeKey({ galaxy, star, body: made.placement.hostBodyId, thing: made.id }), name: made.name, kind: 'station',
        brightness: 0, atM, radiusM: Math.max(...made.boundingBoxM) / 2, reachM: len(made.boundingBoxM) });
    }
  }
  return succeeded({ nodes, paths, missing: built.ok ? [] : [built.error] });
}
