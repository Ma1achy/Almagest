import type { StarPlace } from '../../../universe/address';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { placeKey, type PlaceKey } from '../../../universe/address/place-key';

export function systemAddress(galaxy: string, star: StarPlace | undefined): PlaceKey | undefined {
  if (star && catalogueAddress(galaxy).ok) return placeKey({ galaxy, star });
}
