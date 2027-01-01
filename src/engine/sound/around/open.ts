import { failed, succeeded } from '../../../core/result';
import { placeParts, placeKey } from '../../../universe/address/place-key';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { atPlace } from '../../run/fields/addressed';
import { trafficAt } from './sources/people';
import type { Around, Walker } from './here';

export async function openAround(take: Take, seed: number, asked: PlaceAsked, walker: Walker, coarse = false): Promise<Answer<Around>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world to hear' });
  const { galaxy, star, body } = parts.value, address = placeKey({ galaxy, star, body }), place = { address, moment: asked.moment };
  const later = failed({ kind: 'part-not-in-yet', what: 'nearby sound sources' });
  const [waters, weather, life, ground, contact, peoples, vehicles, substances, planet] = await Promise.all([
    atPlace(take, 'waters', place), atPlace(take, 'weather', place), coarse ? later : atPlace(take, 'life', place), atPlace(take, 'ground', place),
    coarse ? later : atPlace(take, 'contact', place), coarse ? later : atPlace(take, 'peoples', place), coarse ? later : atPlace(take, 'vehicles', place), coarse ? later : atPlace(take, 'substances', place), atPlace(take, 'planet', place),
  ]);
  if (!ground.ok) return ground;
  const groundM = (direction: Vec3): Answer<number> => {
    const found = ground.value.at({ direction, cellM: 2 });
    return found.ok ? succeeded(found.value.reliefM) : found;
  };
  const traffic = vehicles.ok ? await trafficAt(vehicles.value, walker, seed) : undefined;
  return succeeded({ address, coarse, traffic, atmosphere: planet.ok ? succeeded(planet.value.airShares) : planet, moment: asked.moment, seed, walker, radiusM: ground.value.radiusM, land: ground.value.land, groundM, waters, weather, life, ground, contact, peoples, vehicles, substances });
}
