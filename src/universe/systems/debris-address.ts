import { placeKey, type PlaceParts } from '../address/place-key';

export function debrisAddress(place: Pick<PlaceParts, 'galaxy' | 'star'>, kind: 'ring' | 'belt', body: string, index?: number): string {
  const thing = index === undefined ? undefined : kind === 'ring' ? `ring ${index}` : String(index);
  return placeKey({ ...place, body, thing });
}
