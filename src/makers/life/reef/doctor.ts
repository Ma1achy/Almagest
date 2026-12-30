import { sayFault, type Take } from '../../../universe/address/faces';
import { reefDoctor, type ReefDoctorAsk, type ReefDoctorLine } from './tools';

export async function checkReef(ask: ReefDoctorAsk, take?: Take): Promise<ReefDoctorLine> {
  if (take && !ask.address) {
    const waters = await take('waters');
    if (!waters.ok) return { of: 'reef', state: 'fails', says: sayFault(waters.error), next: 'doctor' };
  }
  return reefDoctor(ask, take);
}
