import { sayFault, type Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { reefDoctor, type ReefDoctorAsk, type ReefDoctorLine } from './tools';

export async function checkReef(ask: ReefDoctorAsk, take?: Take): Promise<ReefDoctorLine> {
  const place = ask.address ? placeParts(ask.address) : undefined;
  if (take && (!ask.address || (place?.ok && !place.value.body))) {
    const waters = await take('waters');
    if (!waters.ok) return { of: 'reef', state: 'fails', says: sayFault(waters.error), next: 'doctor' };
    return reefDoctor({ ...ask, address: null }, take);
  }
  return reefDoctor(ask, take);
}
