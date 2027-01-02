import { sayFault, type Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';

export async function diagnoseWithin({ address, moment }: { address: string | null; moment: Moment }, take?: Take) {
  if (!address || !take) return { of: 'light-within', state: 'late' as const, says: 'Choose a surface to inspect scattered light.' };
  const face = await take('within');
  const result = face.ok ? await face.value.of({ address, moment }) : face;
  if (!result.ok) return { of: 'light-within', state: 'late' as const, says: sayFault(result.error) };
  return { of: 'light-within', state: 'healthy' as const, says: 'Surface and lighting inputs opened.', next: 'light-within why 1 0 0 1 ' + address };
}
