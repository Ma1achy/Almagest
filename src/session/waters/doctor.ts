import { atPlace } from '../../engine/run/fields/addressed';
import type { Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { DoctorAsk, DoctorLine } from '../plug/cards';
import { sayFault } from '../plug/register';

export async function waterDoctor({ address, moment }: DoctorAsk, take: Take | undefined): Promise<DoctorLine> {
  const where = placeParts(address ?? '');
  if (!where.ok || !where.value.body || !take) {
    return { of: 'waters', state: 'late', says: 'Choose a world to read its waters.', next: 'water worlds' };
  }
  const { galaxy, star, body } = where.value;
  const world = placeKey({ galaxy, star, body });
  const next = 'water at ' + world;
  const read = await atPlace(take, 'waters', { address: world, moment });
  if (!read.ok) {
    const { error } = read;
    const state = error.kind === 'not-loaded' || error.kind === 'circle' || error.kind === 'outside-law' ? 'fails' : 'late';
    return { of: 'waters', state, says: sayFault(error), next };
  }
  const supply = await read.value.supply?.();
  if (!supply) return { of: 'waters', state: 'healthy', says: 'The dated water face answers for this world.', next };
  if (!supply.ok) return {
    of: 'waters', state: supply.error.kind === 'nothing-there' ? 'healthy' : 'late',
    says: sayFault(supply.error), next: 'water supply ' + world,
  };
  const { afterUse } = supply.value;
  return { of: 'waters', state: 'healthy', says: afterUse.ok ? 'Water, regional runoff and saved annual use answer at this date.'
    : 'Water and regional runoff answer at this date. ' + sayFault(afterUse.error), next };
}
