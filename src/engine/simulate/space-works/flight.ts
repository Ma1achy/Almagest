import { failed, succeeded } from '../../../core/result';
import { describeSpaceWorkFault } from '../../../makers/built/space-works/faults';
import { makersAt } from '../../../makers/built/space-works/design/people-face';
import type { Works } from '../../../makers/built/space-works/gives';
import { distanceFromPrimaryStarM, sinkTempForPlacementK, systemTotalStarLuminosityW } from '../../../makers/built/space-works/orbits';
import type { PeopleHere } from '../../../makers/built/space-works/levels';
import { sizeShip, type ShipConstruction, type ShipFlight, type ShipNeed, type ShipRoundTrip, type TransferDemand, type TransferLeg } from '../../../makers/built/space-works/ship';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import { gravity, type Body, type StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

export function flightsOf(take: Take, system: StarSystem, address: PlaceKey, at: Moment, builders: readonly PeopleHere[],
  imagined: boolean): Pick<Works, 'ship' | 'roundTrip'> {
  function builder(from: PlaceKey): Answer<PeopleHere> {
    const point = placeParts(from);
    if (!point.ok || !point.value.body || placeKey({ galaxy: point.value.galaxy, star: point.value.star }) !== address) {
      return failed({ kind: 'nothing-there', address: from, what: 'a ship’s departure world in this system' });
    }
    const own = builders.find(builder => builder.body.id === point.value.body);
    return own ? succeeded(own) : failed({ kind: 'nothing-there', address: from, what: 'spacefaring makers at departure' });
  }

  async function transfer(from: PlaceKey, to: PlaceKey, moment: Moment): Promise<Answer<TransferLeg>> {
    const journeys = await atPlace(take, 'journeys', { address: from, moment });
    if (!journeys.ok) return journeys;
    return journeys.value.transfer(to);
  }

  function construction(need: ShipNeed, demand: TransferDemand, own: PeopleHere): Answer<ShipConstruction> {
    const people = makersAt(own.record, at, system.spec.elements);
    if (!people?.spaceCapable) return failed({ kind: 'nothing-there', address: need.from, what: 'spacefaring makers at departure' });
    const built = sizeShip(need, demand, people, at, imagined);
    return built.ok ? built : failed({ kind: 'outside-law', law: 'ship construction', says: describeSpaceWorkFault(built.error) });
  }

  function demandAt(body: Body, leg: TransferLeg): TransferDemand {
    const { burnDeltaVMs, peakMeanAccelerationMs2, from } = leg;
    const departureM = body.radius + (from.heightM ?? 0);
    return {
      burnDeltaVMs, burnDurationS: burnDeltaVMs / peakMeanAccelerationMs2,
      surfaceLaunch: from.surface, surfaceGravityMs2: gravity(body),
      sinkTempK: sinkTempForPlacementK(systemTotalStarLuminosityW(system), distanceFromPrimaryStarM(system, body), body, departureM),
    };
  }

  return {
    async ship(need): Promise<Answer<ShipFlight>> {
      const own = builder(need.from);
      if (!own.ok) return own;
      const leg = await transfer(need.from, need.to, at);
      if (!leg.ok) return leg;
      const built = construction(need, demandAt(own.value.body, leg.value), own.value);
      if (!built.ok) return built;
      const { reference, departure, arrival } = leg.value;
      return succeeded({ ...built.value, reference, departure, arrival });
    },
    async roundTrip(need, returnAt): Promise<Answer<ShipRoundTrip>> {
      const own = builder(need.from);
      if (!own.ok) return own;
      const outbound = await transfer(need.from, need.to, at);
      if (!outbound.ok) return outbound;
      if (returnAt < outbound.value.arrival.moment) {
        return failed({ kind: 'outside-law', law: 'ship timetable', says: 'Schedule the return at or after the outbound arrival.' });
      }
      const inbound = await transfer(need.to, need.from, returnAt);
      if (!inbound.ok) return inbound;
      const port = system.bodies.find(body => body.id === inbound.value.from.bodyId);
      if (!port) return failed({ kind: 'nothing-there', address: need.to, what: 'the port body at dispatch' });
      const taxed = [demandAt(own.value.body, outbound.value), demandAt(port, inbound.value)];
      const burnDeltaVMs = outbound.value.burnDeltaVMs + inbound.value.burnDeltaVMs;
      const peakMs2 = Math.max(outbound.value.peakMeanAccelerationMs2, inbound.value.peakMeanAccelerationMs2);
      const built = construction(need, {
        burnDeltaVMs, burnDurationS: burnDeltaVMs / peakMs2,
        surfaceLaunch: taxed.some(leg => leg.surfaceLaunch),
        surfaceGravityMs2: Math.max(...taxed.map(leg => leg.surfaceGravityMs2)),
        sinkTempK: Math.max(...taxed.map(leg => leg.sinkTempK)),
      }, own.value);
      return built.ok ? succeeded({ carrier: built.value, outbound: outbound.value, inbound: inbound.value }) : built;
    },
  };
}
