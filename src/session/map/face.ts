import { failed, succeeded } from '../../core/result';
import { systemReachM } from '../../engine/simulate/worlds/system/reach';
import type { Answer, Face, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../universe/address/place-key';
import { luminosity } from '../../universe/systems/record';
import type { JourneyOrder } from '../../journey/ship/gives';
import { outward } from '../star-systems/placement';
import { chartMarks, pickMark, type ChartSign } from './camera';
import type { MapOf, MapPath, MapViewport } from './gives';
import { courseOnMap } from './course';
import { systemMap } from './system';

export function mapFace(take: Take): Face<MapOf> {
  return { of: async (asked: PlaceAsked): Promise<Answer<MapOf>> => {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.star) return failed({ kind: 'part-not-in-yet', what: 'web and galaxy map branches' });
    if (parts.value.ground) return failed({ kind: 'part-not-in-yet', what: 'the ground map branch' });
    const { galaxy, star } = parts.value, address = placeKey({ galaxy, star });
    const births = await take('births');
    if (!births.ok) return births;
    const born = await births.value.of({ ...asked, address });
    if (!born.ok) return born;
    const { system } = born.value, map = systemMap(system, asked.moment, false), project = outward(system);
    const signs: ChartSign[] = map.bodies.map((body, i) => ({
      address: placeKey({ galaxy, star, body: body.id }), name: body.name, kind: body.kind,
      brightness: body.kind === 'star' ? luminosity(system.bodies[i]!) : 0, positionM: body.at, radiusM: body.radius,
    }));
    const paths: MapPath[] = map.orbits.map(orbit => ({ address: placeKey({ galaxy, star, body: orbit.id }), pointsM: orbit.points }));
    for (const belt of map.belts) for (const edge of belt.edges) paths.push({ address: placeKey({ galaxy, star, body: belt.id }), pointsM: edge });
    const works = await take('works');
    const built = works.ok ? await works.value.of({ ...asked, address }) : works;
    if (built.ok) for (const station of built.value.stations) {
      if (station.lifecycle.stage === 'not-yet-begun' || station.lifecycle.stage === 'fallen') continue;
      const { record, orbitState } = station;
      signs.push({ address: placeKey({ galaxy, star, body: record.placement.hostBodyId, thing: record.id }), name: record.name, kind: 'station',
        brightness: 0, positionM: project(orbitState.systemPositionM), radiusM: Math.max(...record.boundingBoxM) / 2 });
    }
    const missing = built.ok ? [] : [built.error];
    const axes = [project([1, 0, 0]), project([0, -1, 0]), project([0, 0, 1])] as const;
    const reachM = systemReachM(system);
    const view = (viewport: MapViewport) => {
      const marks = chartMarks(viewport, signs, reachM, axes);
      return marks.ok ? succeeded({ address, marks: marks.value, paths, missing }) : marks;
    };
    return succeeded({
      signs: most => signs.slice(0, most),
      view,
      pick: (viewport, xPx, yPx) => {
        const found = view(viewport);
        return found.ok ? succeeded(pickMark(found.value.marks, xPx, yPx)) : found;
      },
      course: (from: PlaceKey, order: JourneyOrder, most: number) => courseOnMap(take, asked.moment, address, from, order, most),
    });
  } };
}
