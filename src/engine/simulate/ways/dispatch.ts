import { failed, succeeded, unhandled } from '../../../core/result';
import type { VehicleWorks, WhyVehicle } from '../../../makers/built/vehicles/gives';
import { prepareVehicleTraffic, type VehicleJourney, type VehicleTraffic } from '../../../makers/built/ways/vehicle-traffic';
import type { VehicleWayFault } from '../../../makers/built/ways/vehicle-way';
import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';

const works = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'freight dispatch', says });

export async function dispatchVehicles(
  transport: VehicleWorks, why: (address: PlaceKey, moment: Moment) => Promise<Answer<WhyVehicle>>,
): Promise<Answer<VehicleTraffic>> {
  const stations = new Map(transport.stations.map(station => [station.address, station]));
  const corridors = new Map(transport.corridors.map(corridor => [corridor.id, corridor]));
  const journeys: VehicleJourney[] = [];
  const atStation = new Map(transport.commissions.map(commission => [commission.address, commission.station]));
  const bookedFreight = new Map<PlaceKey, { readonly destination: PlaceKey; readonly freightKg: number; readonly trips: readonly PlaceKey[] }>();
  const orders = [...transport.freight].sort((a, b) => a.notBefore < b.notBefore ? -1 : a.notBefore > b.notBefore ? 1 : a.address < b.address ? -1 : 1);
  for (const freight of orders) {
    const corridor = corridors.get(freight.way);
    const from = stations.get(freight.from), to = stations.get(freight.to);
    const parts = placeParts(freight.address);
    const source = freight.direction === 1 ? corridor?.from : corridor?.to;
    const destination = freight.direction === 1 ? corridor?.to : corridor?.from;
    if (!corridor || !from || !to || source !== from.address || destination !== to.address ||
      !parts.ok || !parts.value.body || !parts.value.thing || !Number.isFinite(freight.freightKg) ||
      freight.freightKg < 0 || bookedFreight.has(freight.address)) return works('Give the freight an addressed route, matching stations and a finite load.');

    const prior = freight.transferFrom === undefined ? undefined : bookedFreight.get(freight.transferFrom);
    if (freight.transferFrom !== undefined && (!prior || prior.destination !== from.address || prior.freightKg < freight.freightKg))
      return works('Match the transfer to enough incoming freight at the same station.');
    const tripAddresses: PlaceKey[] = [];
    let remainsKg = freight.freightKg;
    let trip = 0;
    const addresses = [...new Set(freight.available)].sort();
    for (const address of addresses) {
      if (remainsKg <= 0) break;
      if (atStation.get(address) !== from.address) continue;
      const found = await why(address, freight.notBefore);
      if (!found.ok) return found;
      const reading = found.value;
      if (reading.kind !== 'working-design' || reading.age.state !== 'working' && reading.age.state !== 'mended') continue;
      const vehicle = reading.design.vehicle;
      if (vehicle.cargoKg <= 0 || vehicle.medium !== corridor.medium || !from.kinds.includes(vehicle.station) || !to.kinds.includes(vehicle.station)) continue;
      const tripAddress = placeKey({ ...parts.value, thing: parts.value.thing + ' trip ' + trip });
      tripAddresses.push(tripAddress);
      journeys.push({ address: tripAddress, after: prior?.trips, way: corridor.id, vehicle,
        wanted: freight.notBefore, direction: freight.direction, lane: freight.lane, gapM: freight.gapM });
      trip++;
      atStation.set(address, to.address);
      remainsKg -= vehicle.cargoKg;
    }
    bookedFreight.set(freight.address, { destination: to.address, freightKg: freight.freightKg, trips: tripAddresses });
    if (prior && freight.transferFrom !== undefined) bookedFreight.set(freight.transferFrom, { ...prior, freightKg: prior.freightKg - freight.freightKg });
    if (remainsKg > 0) return works(`The available carriers cannot move ${remainsKg} kg from ${freight.from} to ${freight.to}.`);
  }

  const traffic = prepareVehicleTraffic(transport.corridors, journeys, transport.crossings);
  if (!traffic.ok) return wayFault(traffic.error);
  for (const trip of traffic.value.journeys) {
    const afterWaiting = await why(trip.vehicle.address, trip.end);
    if (!afterWaiting.ok) return afterWaiting;
    if (afterWaiting.value.kind !== 'working-design' ||
        afterWaiting.value.age.state !== 'working' && afterWaiting.value.age.state !== 'mended')
      return works(`The carrier ${trip.vehicle.address} is out of service before its journey would end.`);
  }
  return succeeded(traffic.value);
}

function wayFault(fault: VehicleWayFault): Answer<never> {
  switch (fault.kind) {
    case 'uncertified-way': return failed({ kind: 'part-not-in-yet', what: fault.what + ' on ' + fault.way });
    case 'blocked-vehicle': return failed({ kind: 'outside-law', law: fault.law, says: `${fault.address} cannot carry its load along ${fault.way}.` });
    case 'invalid-crossing': return works('Survey the clearance of crossing ' + fault.crossing + '.');
    case 'unknown-way': return works('Survey the way ' + fault.way + ' before booking it.');
    case 'invalid-journey': return works(fault.says);
    default: return unhandled(fault);
  }
}
