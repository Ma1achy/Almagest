import { failed, succeeded, type Result } from '../../core/result';
import type { AnswerFault, PlaceAsked, Take } from '../address/faces';
import type { StarPlace } from '../address';
import { placeKey, placeParts, type PlaceParts } from '../address/place-key';
import type { SystemAgeState } from '../ages/system';
import type { StarSystem } from './record';

const todays = new WeakMap<StarSystem, StarSystem>();
export const todayOf = (system: StarSystem): StarSystem => todays.get(system) ?? system;
export function datedFrom(source: StarSystem, dated: StarSystem): StarSystem {
  const today = todayOf(source);
  if (dated !== today) todays.set(dated, today);
  return dated;
}

export const systemWithAge = (system: StarSystem, ageGyr: number): StarSystem =>
  system.spec.age === ageGyr ? system : datedFrom(system, { ...system, spec: { ...system.spec, age: ageGyr } });

export async function datedSystemAt(take: Take, asked: PlaceAsked): Promise<Result<{
  readonly place: Pick<PlaceParts, 'galaxy'> & { readonly star: StarPlace };
  readonly dated: SystemAgeState;
}, AnswerFault>> {
  const parted = placeParts(asked.address);
  if (!parted.ok || !parted.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star system' });
  const place = { galaxy: parted.value.galaxy, star: parted.value.star };
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const found = await ages.value.of({ ...asked, address: placeKey(place) });
  if (!found.ok) return found;
  if (!found.value.system) return failed({ kind: 'part-not-in-yet', what: 'the star system at ' + asked.address });
  return succeeded({ place, dated: found.value.system });
}
