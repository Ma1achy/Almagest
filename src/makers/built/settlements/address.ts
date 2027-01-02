import { placeKey, placeParts } from '../../../universe/address/place-key';

export function settlementPart(parent: string, part: string): string {
  const read = placeParts(parent);
  if (!read.ok || !read.value.body) return parent + '/' + part;
  const thing = read.value.thing ? read.value.thing + '/' + part : part;
  return placeKey({ ...read.value, thing });
}
