import { atPlace } from '../../engine/run/fields/addressed';
import type { Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { DoctorAsk, DoctorLine } from '../plug/cards';
import { viewFaultWords } from './faults';

export async function goodViewsDoctor({ address, moment }: DoctorAsk, take: Take | undefined): Promise<DoctorLine> {
  const parsed = placeParts(address ?? '');
  if (!parsed.ok || !parsed.value.body || !take) {
    return {
      of: 'good-views',
      state: 'late',
      says: 'Choose a world to score views and hours.',
      next: 'good-views offers <galaxy>star>body>',
    };
  }
  const { galaxy, star, body } = parsed.value;
  const world = placeKey({ galaxy, star, body });
  const next = 'good-views offers ' + world;
  const opened = await atPlace(take, 'good-views', { address: world, moment });
  if (!opened.ok) {
    const { error } = opened;
    const state = error.kind === 'not-loaded' || error.kind === 'circle' || error.kind === 'outside-law' ? 'fails' : 'late';
    return { of: 'good-views', state, says: viewFaultWords(error), next };
  }
  const missing = opened.value.unavailable;
  if (missing.length > 0) {
    return {
      of: 'good-views',
      state: 'healthy',
      says: `Good views answers for this world without ${missing.map(entry => entry.face).join(', ')}.`,
      next,
    };
  }
  return {
    of: 'good-views',
    state: 'healthy',
    says: 'Good views scores places, hours, stands, lenses and rare events for this world.',
    next,
  };
}
