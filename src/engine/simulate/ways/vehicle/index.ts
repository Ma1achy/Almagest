import { failed, succeeded } from '../../../../core/result';
import type { NetworkVehicleWorks, VehicleWorks, Vehicles, WhyVehicle } from '../../../../makers/built/vehicles/gives';
import type { Answer, Face, Take } from '../../../../universe/address/faces';
import { holds, placeKey, placeParts, type PlaceKey } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import { atPlace } from '../../../run/fields/addressed';
import { commissionVehicle } from '../commission';
import { dispatchVehicles } from '../dispatch';
import { pictureOfVehicles } from './picture';

const servesVehicles = <T extends object>(world: T): world is T & NetworkVehicleWorks =>
  'vehicleWorks' in world && typeof world.vehicleWorks === 'function';

export async function openVehicles(take: Take, seed: number): Promise<Face<Vehicles>> {
  return { async of(asked): Promise<Answer<Vehicles>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body)
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for the vehicles' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body });
    const place = { ...asked, address };
    const networks = await atPlace(take, 'networks', place);
    if (!networks.ok) return networks;
    if (!servesVehicles(networks.value)) return failed({ kind: 'part-not-in-yet', what: 'vehicle commissions, way surveys and freight from the networks' });
    const works: Answer<VehicleWorks> = networks.value.vehicleWorks();
    if (!works.ok) return works;
    const transport = works.value;
    if (transport.stations.some(station => station.address === address || !holds(address, station.address)) ||
        transport.corridors.some(corridor => corridor.way.worldAddress !== address) ||
        transport.commissions.some(commission => commission.address === address || !holds(address, commission.address)))
      return failed({ kind: 'outside-law', law: 'vehicle address', says: 'Ways, stations and commissions must be addressed on the same world.' });
    const commissions = new Map(transport.commissions.map(commission => [commission.address, commission]));
    if (commissions.size !== transport.commissions.length)
      return failed({ kind: 'outside-law', law: 'vehicle address', says: 'Give each commissioned vehicle a distinct address.' });
    const why = async (key: PlaceKey, moment: Moment = asked.moment): Promise<Answer<WhyVehicle>> => {
      const commission = commissions.get(key);
      if (!commission || !holds(address, key)) return failed({ kind: 'nothing-there', address: key, what: 'a commissioned vehicle' });
      return commissionVehicle(take, seed, { ...place, moment }, commission);
    };
    const traffic = await dispatchVehicles(transport, why);
    const current = traffic.ok ? succeeded(traffic.value.at(asked.moment)) : traffic;
    return succeeded({
      why,
      at(spot) { return current.ok ? pictureOfVehicles(current.value, transport.corridors, spot) : current; },
      summary() {
        if (!traffic.ok) return traffic;
        if (!current.ok) return current;
        return succeeded({ moving: current.value.length, lanes: transport.corridors.length, shipments: traffic.value.journeys.length });
      },
    });
  } };
}
