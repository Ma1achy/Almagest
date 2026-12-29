import { failed, succeeded } from '../../../core/result';
import type { Answer, Spot } from '../../../universe/address/faces';
import { placeKey, type PlaceParts, type TileAt } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { MindsSummary } from '../biospheres/minds';
import { slotsInGroup } from './yield';

export type AnimalPopulation = MindsSummary['populations'][number];

export interface AnimalGroup {
  readonly address: string;
  readonly groupIndex: number;
  readonly count: number;
  readonly population: AnimalPopulation;
  memberAddress(slotIndex: number): string;
}

export interface AnimalInventory {
  readonly address: string;
  readonly tile: TileAt;
  readonly spot: Spot;
  readonly moment: Moment;
  readonly areaM2: number;
  readonly count: number;
  readonly groups: readonly AnimalGroup[];
}

export function animalInventory(body: PlaceParts, tile: TileAt, spot: Spot, census: MindsSummary): Answer<AnimalInventory> {
  const place = { galaxy: body.galaxy, star: body.star, body: body.body, ground: tile };
  const address = placeKey(place);
  const groups: AnimalGroup[] = [];
  let count = 0;
  for (const population of census.populations) {
    const { speciesId, count: capacityTotal, groupCount } = population;
    if (!Number.isSafeInteger(capacityTotal) || !Number.isSafeInteger(groupCount) || groupCount < 0 ||
        groupCount > capacityTotal || (capacityTotal > 0 && groupCount === 0)) {
      return failed({ kind: 'outside-law', law: 'animal census groups', says: `Each group of ${speciesId} needs at least one member.` });
    }
    const slotsPerGroup = Math.ceil(capacityTotal / Math.max(1, groupCount));
    const species = encodeURIComponent(speciesId);
    for (let groupIndex = 0; groupIndex < groupCount; groupIndex++) {
      const key = `${species}/${groupIndex}`;
      const members = slotsInGroup({ capacityTotal, groupCount, slotsPerGroup }, groupIndex);
      groups.push({
        address: placeKey({ ...place, thing: `herd/${key}` }),
        groupIndex, count: members, population,
        memberAddress: slotIndex => placeKey({ ...place, thing: `animal/${key}/${slotIndex}` }),
      });
    }
    count += capacityTotal;
  }
  return succeeded({ address, tile, spot, moment: census.moment, areaM2: census.areaM2, count, groups });
}
