import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { StarSystem } from '../../universe/systems/record';
import { placeParts } from '../../universe/address/place-key';
import { atPlace } from '../../engine/run/fields/addressed';
import { standingStations, type EvaluatedStationWork, type SystemSpaceWorks } from '../../makers/built/space-works/levels';

export type CatalogueCraft = {
  readonly kind: 'space-station';
  readonly seed: number;
  readonly station: EvaluatedStationWork;
};

export function craftOn(works: SystemSpaceWorks, bodyId?: string): readonly CatalogueCraft[] {
  return standingStations(works)
    .filter(({ record }) => !bodyId || record.placement.hostBodyId === bodyId)
    .map(station => ({ kind: 'space-station', seed: station.record.seed, station }));
}

export interface DatedCraft {
  readonly system: StarSystem;
  readonly craft: readonly CatalogueCraft[];
}

export async function datedCraftAt(take: Take, asked: PlaceAsked): Promise<Answer<DatedCraft>> {
  const place = placeParts(asked.address);
  if (!place.ok || !place.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star for space works' });
  const works = await atPlace(take, 'works', asked);
  if (!works.ok) return works;
  const thing = place.value.thing;
  const craft = craftOn(works.value, thing ? undefined : place.value.body);
  return succeeded({
    system: works.value.system,
    craft: thing ? craft.filter(({ station }) => station.record.address === asked.address) : craft,
  });
}

export async function craftAt(take: Take, asked: PlaceAsked): Promise<Answer<readonly CatalogueCraft[]>> {
  const dated = await datedCraftAt(take, asked);
  return dated.ok ? succeeded(dated.value.craft) : dated;
}
