import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, Take } from '../../../universe/address/faces';
import type { Building } from '../../../makers/built/towns/buildings/gives';
import type { BuildingContact } from '../../run/things/gives';
import { laidSolid } from '../../run/things/laid-solid';
import { makeBodyTangentFrame } from './draw';
import { laidVertices, onPlot } from './laid';

export function contactFor(building: Building): Answer<BuildingContact> {
  if (!building.site) return failed({ kind: 'part-not-in-yet', what: 'the building’s ground frame' });
  const { centreDir, radiusM } = building.site;
  const place = onPlot(makeBodyTangentFrame(0, centreDir, radiusM), building.placement);
  return succeeded({
    at: spot => {
      const reading = building.at(spot);
      if (!reading.ok) return reading;
      return succeeded(laidSolid(building.plot.building.id, building.wallStuff, reading.value, [...place(0, 0, 0)],
        (mesh, copy) => laidVertices(mesh, copy, place)));
    },
    doors: building.doors.map(door => ({ ...door, atM: [...place(...door.atM)] })),
  });
}

export async function openBuildingContact(take: Take): Promise<Face<BuildingContact>> {
  const face = await take('buildings');
  return { async of(asked): Promise<Answer<BuildingContact>> {
    if (!face.ok) return face;
    const building = await face.value.of(asked);
    return building.ok ? contactFor(building.value) : building;
  } };
}
