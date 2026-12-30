import { failed, succeeded } from '../../../core/result';
import { craftAt, type CatalogueCraft } from '../../../search/catalogue/craft';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { PlaceParts } from '../../../universe/address/place-key';
import type { MissingFact } from '../gives';
import { reading, step, type Before } from './step';

function stationStep(asked: PlaceAsked, { station }: CatalogueCraft): Before {
  const { record, lifecycle } = station;
  return step({ ...asked, address: record.address }, 'station', record.name, [
    reading('Orbital radius', lifecycle.currentOrbitalRadiusM, 'm'),
    reading('Mass', station.activeMassKg, 'kg'),
  ], [lifecycle.why]);
}

interface OrbitFacts {
  readonly stations: readonly CatalogueCraft[];
  readonly nearby: readonly Before[];
  readonly own?: Before;
  readonly faults: readonly MissingFact[];
}

export async function orbitFacts(take: Take, asked: PlaceAsked, parts: PlaceParts, peoples: number): Promise<Answer<OrbitFacts>> {
  if (parts.ground || parts.thing === 'people' || (!(peoples > 0) && !parts.thing)) {
    return succeeded({ stations: [], nearby: [], faults: [] });
  }
  const found = await craftAt(take, asked);
  if (!found.ok && parts.thing) return found;
  const faults: MissingFact[] = found.ok ? [] : [{ address: asked.address, stage: 'station', fault: found.error }];
  const stations = found.ok ? found.value : [];
  const nearby = stations.map(station => stationStep(asked, station));
  const own = parts.thing && nearby.find(entry => entry.address === asked.address) || undefined;
  if (parts.thing && !own) return failed({ kind: 'nothing-there', address: asked.address, what: 'an orbital work at this date' });
  return succeeded({ stations, nearby, own, faults });
}
