import { sayFault, type PlaceAsked, type Take } from '../../../../universe/address/faces';

type Asked = Pick<PlaceAsked, 'moment'> & { readonly address: PlaceAsked['address'] | string | null };

export async function withinDoctor({ address, moment }: Asked, take?: Take) {
  const of = 'light-within';
  if (!address || !take) return { of, state: 'late' as const, says: 'Choose a surface to inspect scattered light.' };
  const face = await take('within');
  const result = face.ok ? await face.value.of({ address, moment }) : face;
  if (!result.ok) return { of, state: 'late' as const, says: sayFault(result.error) };
  return { of, state: 'healthy' as const, says: 'Surface and lighting inputs opened.', next: 'light-within why 1 0 0 1 ' + address };
}
