import { succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import { spaceWorksRegisterFields } from './people-maps';

export const worksFields = spaceWorksRegisterFields.map(entry => ({
  id: entry.id, name: entry.name, unit: entry.unit, scale: entry.scale, family: entry.family,
  range: entry.unit === 'share' ? [0, 1] as const : 'sample' as const, colour: entry.unit === 'share' ? 'linear' as const : 'powers of ten' as const,
  shape: entry.shape, finest: 'dated space works', cost: 'system reading', state: entry.state,
  source: entry.source, reads: [], faces: ['works'] as const,
  async from(asked: PlaceAsked, take: Take): Promise<Answer<() => number>> {
    const read = await atPlace(take, 'works', asked);
    if (!read.ok) return read;
    const place = placeParts(asked.address);
    const sample = entry.scale === 'planet' && place.ok
      ? read.value.groundSlots.filter(slot => slot.bodyId === place.value.body && slot.activeAtMoment).length
      : entry.readSystem(read.value);
    return succeeded(() => sample);
  },
}));
