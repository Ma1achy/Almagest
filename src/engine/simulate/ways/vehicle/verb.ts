import { failed, succeeded, type Result } from '../../../../core/result';
import { vehicleBases } from '../../../../makers/built/vehicles/bases';
import { directionFromLatLon } from '../../../../makers/built/ways/ground-sample';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import { atPlace } from '../../../run/fields/addressed';

interface VehicleAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly address: string | null;
  readonly moment: Moment;
  readonly take: Take;
}

type VehicleVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function vehicleVerb(ask: VehicleAsk): Promise<Result<unknown, VehicleVerbFault>> {
  const [action = 'bases', address = ask.address, lat, lon] = ask.args;
  if (action === 'bases') return succeeded(vehicleBases);
  if (!address) return failed({ kind: 'usage', say: 'Give the address of a vehicle or world.' });
  const opened = await atPlace(ask.take, 'vehicles', { address, moment: ask.moment });
  if (!opened.ok) return opened;
  if (action === 'why') return opened.value.why(address);
  if (action === 'traffic') return opened.value.summary();
  if (action === 'flow') {
    const latitude = Number(lat), longitude = Number(lon), cellM = Number(ask.flags.cell);
    if (![latitude, longitude, cellM].every(Number.isFinite) || Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180 || cellM <= 0)
      return failed({ kind: 'usage', say: 'Give latitude and longitude in degrees and --cell in metres.' });
    const direction = directionFromLatLon(latitude * Math.PI / 180, longitude * Math.PI / 180);
    return opened.value.at({ direction, cellM });
  }
  return failed({ kind: 'usage', say: 'Use vehicle bases, why, traffic or flow.' });
}

export async function vehicleDoctor(ask: Pick<VehicleAsk, 'address' | 'moment'>, take?: Take) {
  if (!ask.address || !take) return undefined;
  const opened = await atPlace(take, 'vehicles', { address: ask.address, moment: ask.moment });
  if (!opened.ok) return { of: 'Vehicles', state: 'late' as const,
    says: opened.error.kind === 'part-not-in-yet' ? 'Not in yet: ' + opened.error.what : opened.error.kind, next: 'vehicle traffic' };
  const traffic = opened.value.summary();
  return traffic.ok ? { of: 'Vehicles', state: 'healthy' as const,
    says: `${traffic.value.shipments} journeys reserved on ${traffic.value.lanes} surveyed ways.`, next: 'vehicle traffic' }
    : { of: 'Vehicles', state: 'fails' as const, says: traffic.error.kind === 'outside-law' ? traffic.error.says : traffic.error.kind, next: 'vehicle traffic' };
}
