import { failed, succeeded } from '../../../core/result';
import { placeParts, placeKey } from '../../../universe/address/place-key';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { atPlace } from '../../run/fields/addressed';
import type { Around, Walker } from './here';

export async function openAround(take: Take, seed: number, asked: PlaceAsked, walker: Walker): Promise<Answer<Around>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world to hear' });
  const { galaxy, star, body } = parts.value, address = placeKey({ galaxy, star, body }), place = { address, moment: asked.moment };
  const [waters, weather, life, ground, contact, peoples, vehicles, substances] = await Promise.all([
    atPlace(take, 'waters', place), atPlace(take, 'weather', place), atPlace(take, 'life', place), atPlace(take, 'ground', place),
    atPlace(take, 'contact', place), atPlace(take, 'peoples', place), atPlace(take, 'vehicles', place), atPlace(take, 'substances', place),
  ]);
  if (!ground.ok) return ground;
  const groundM = (direction: Vec3): Answer<number> => {
    const found = ground.value.at({ direction, cellM: 2 });
    return found.ok ? succeeded(found.value.heightM) : found;
  };
  return succeeded({ address, moment: asked.moment, seed, walker, radiusM: ground.value.radiusM, groundM, waters, weather, life, ground, contact, peoples, vehicles, substances });
}
