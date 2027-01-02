import { broken } from '../../../core/result';
import { placeKey, placeParts } from '../../../universe/address/place-key';

export function workAddress(systemAddress: string, body: string, thing: string): string {
  const place = placeParts(systemAddress);
  if (!place.ok || !place.value.star) broken('Space works require a star address');
  return placeKey({ galaxy: place.value.galaxy, star: place.value.star, body, thing });
}
