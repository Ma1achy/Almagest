import { failed, succeeded } from '../../../core/result';
import type { Answer, Spot } from '../../../universe/address/faces';
import { placeKey, thingPart, WITHIN, type PlaceParts, type TileAt } from '../../../universe/address/place-key';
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
  readonly populations: readonly AnimalPopulation[];
  readonly groups: readonly AnimalGroup[];
}

const speciesKey = ({ speciesId }: Pick<AnimalPopulation, 'speciesId'>, groupIndex: number) => `${encodeURIComponent(speciesId)}/${groupIndex}`;
export const memberAddress = (tileAddress: string, population: Pick<AnimalPopulation, 'speciesId'>, groupIndex: number, slotIndex: number) =>
  `${tileAddress}${WITHIN}${thingPart(`animal/${speciesKey(population, groupIndex)}/${slotIndex}`)}`;

export function animalInventory(body: PlaceParts, tile: TileAt, spot: Spot, census: MindsSummary): Answer<AnimalInventory> {
  const place = { galaxy: body.galaxy, star: body.star, body: body.body, ground: tile };
  const address = placeKey(place);
  let count = 0;
  for (const population of census.populations) {
    const { speciesId, count: capacityTotal, groupCount } = population;
    if (!Number.isSafeInteger(capacityTotal) || !Number.isSafeInteger(groupCount) || groupCount < 0 ||
        groupCount > capacityTotal || (capacityTotal > 0 && groupCount === 0)) {
      return failed({ kind: 'outside-law', law: 'animal census groups', says: `Each group of ${speciesId} needs at least one member.` });
    }
    count += capacityTotal;
  }
  const { populations } = census;
  let groups: readonly AnimalGroup[] | undefined;
  return succeeded({ address, tile, spot, moment: census.moment, areaM2: census.areaM2, count, populations,
    // source: OURS, a tile may hold 18 000 groups of small animals, and a picture wants the members of some tens
    get groups() { return groups ??= populations.flatMap(population => groupsOf(address, population)); } });
}

function groupsOf(address: string, population: AnimalPopulation): AnimalGroup[] {
  const { count: capacityTotal, groupCount } = population, slotsPerGroup = Math.ceil(capacityTotal / Math.max(1, groupCount));
  return Array.from({ length: groupCount }, (_, groupIndex) => ({
    address: `${address}${WITHIN}${thingPart(`herd/${speciesKey(population, groupIndex)}`)}`,
    groupIndex, count: slotsInGroup({ capacityTotal, groupCount, slotsPerGroup }, groupIndex), population,
    memberAddress: (slotIndex: number) => memberAddress(address, population, groupIndex, slotIndex),
  }));
}
