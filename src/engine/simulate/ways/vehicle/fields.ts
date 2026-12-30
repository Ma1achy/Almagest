import { succeeded } from '../../../../core/result';
import type { PlaceAsked, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';

export const vehicleFields = [{
  id: 'planet.movingVehicles', name: 'Moving vehicles', unit: 'count', scale: 'planet', shape: 'body', family: 'generation',
  colour: 'linear', range: 'sample', finest: 'world', cost: 'scheduled journeys', state: 'used',
  source: 'vehicles face at the requested clock date', reads: [], faces: ['vehicles'],
  async from(asked: PlaceAsked, take: Take) {
    const opened = await atPlace(take, 'vehicles', asked);
    if (!opened.ok) return opened;
    const summary = opened.value.summary();
    return summary.ok ? succeeded(() => summary.value.moving) : summary;
  },
}] as const;
