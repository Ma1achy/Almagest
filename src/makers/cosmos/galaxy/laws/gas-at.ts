import { succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { type GalaxyLaws } from './face';
import { galaxyAt } from './place';
import type { GalaxyLawsError, Vec3Kpc } from './types';

export function gasPerCm3At(laws: GalaxyLaws, pointKpc: Vec3Kpc, moment: Moment = laws.record.referenceMoment): Result<number, GalaxyLawsError> {
  const place = galaxyAt(laws, pointKpc, moment);
  return place.ok ? succeeded(place.value.gas.hydrogenCm3) : place;
}
