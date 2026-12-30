import { succeeded, type Result } from '../../../../core/result';
import { bodyAddress, usage, type Asked, type AskedFault } from '../asked';
import { placesInside } from './places';

export async function placesAsked(asked: Asked): Promise<Result<object, AskedFault>> {
  const address = bodyAddress(asked, 'places');
  if (!address.ok) return address;
  const face = await asked.take('interior');
  if (!face.ok) return face;
  const inside = await face.value.of({ address: address.value, moment: asked.moment });
  if (!inside.ok) return inside;
  const places = placesInside(inside.value);
  if (!places.ok) return usage('The inside of this world could not be read at depth: ' + places.error.kind);
  const wanted = asked.args.slice(1).join(' ').toLowerCase();
  if (!wanted) return succeeded({ address: address.value, radiusM: inside.value.shape.meanRadiusM, places: places.value });
  const found = places.value.find(place => [place.name, place.matter, place.mineral ?? ''].some(word => word.toLowerCase().includes(wanted)));
  return found ? succeeded({ address: address.value, place: found })
    : usage(`No place called ${wanted} here. There are: ${places.value.map(place => place.name).join(', ')}`);
}
