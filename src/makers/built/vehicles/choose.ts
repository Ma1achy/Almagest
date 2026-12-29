import { byName, draw } from '../../../core/random/chain';
import { workshop } from '../kit/workshop';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { vehicleBases, type VehicleUse, type VehicleBase } from './bases';
import { makeVehicle, type VehicleCauses } from './make';
import type { Support, VehicleDrive, VehicleReading, VehicleRefusal } from './record';
import type { ReadHull } from './water';

export interface WorkshopOffer {
  readonly id: string;
  readonly use?: VehicleUse;
  readonly since: Moment;
  readonly craft: VehicleCauses['craft'];
  readonly support: Support;
  readonly drive: VehicleDrive;
}

export interface ChosenVehicle {
  readonly vehicle: VehicleReading;
  readonly offer: string;
  readonly rejected: readonly { readonly offer: string; readonly reason: VehicleRefusal }[];
}

export function chooseVehicle(
  asked: Omit<VehicleCauses, 'support' | 'drive' | 'craft'>, moment: Moment, offers: readonly WorkshopOffer[], readHull: ReadHull,
): Result<ChosenVehicle, { readonly kind: 'no-workshop' } |
  { readonly kind: 'no-working-vehicle'; readonly rejected: ChosenVehicle['rejected'] }> {
  const selection = workshop(offers, moment, offer => {
    const support = offer.use ? varySupport(offer.support, asked.mission, offer.use, offer.drive.kind, asked.seed, vehicleBases) : offer.support;
    return makeVehicle({ ...asked, ...offer, support }, readHull);
  });
  if (!selection.ok) {
    const fault = selection.error;
    return fault.kind === 'no-workshop' ? failed(fault) : failed({ kind: 'no-working-vehicle', rejected: fault.rejected });
  }
  const { assembly, offer, rejected } = selection.value;
  return succeeded({ vehicle: assembly, offer, rejected });
}

export function varySupport(
  support: Support, mission: Pick<VehicleCauses['mission'], 'address' | 'medium'>,
  use: VehicleUse, drive: VehicleDrive['kind'], seed: number, bases: readonly VehicleBase[],
): Support {
  if (!('count' in support)) return support;
  const ranges = bases.filter(base => base.medium === mission.medium && base.support === support.kind &&
    base.drive === drive && base.uses.includes(use))
    .flatMap(base => base.parts.filter(part => part.kind === support.kind).map(part => part.count));
  const counts = [...new Set(ranges.flatMap(([least, most]) => Array.from({ length: most - least + 1 }, (_, i) => least + i)))]
    .filter(count => count <= support.count).sort((a, b) => a - b);
  if (!counts.length) return support;
  return { ...support, count: counts[Math.floor(draw(byName(seed, 'individual', mission.address), 'vehicle.support-count') * counts.length)]! };
}
