import { failed, succeeded } from '../../../core/result';
import { describeSpaceWorkFault } from '../../../makers/built/space-works/faults';
import { makersAt } from '../../../makers/built/space-works/design/people-face';
import { distanceFromPrimaryStarM, sinkTempForPlacementK, systemTotalStarLuminosityW } from '../../../makers/built/space-works/orbits';
import type { PeopleHere } from '../../../makers/built/space-works/levels';
import { sizeShip, type ShipFlight, type ShipNeed } from '../../../makers/built/space-works/ship';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { gravity, type StarSystem } from '../../../universe/systems/record';
import { read, steps, validMoment, type Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

export async function worksFlight(take: Take, system: StarSystem, address: string, at: Moment, builders: readonly PeopleHere[], imagined: boolean, need: ShipNeed): Promise<Answer<ShipFlight>> {
  const point = placeParts(need.from);
  if (!point.ok || !point.value.body || placeKey({ galaxy: point.value.galaxy, star: point.value.star }) !== address) {
    return failed({ kind: 'nothing-there', address: need.from, what: 'a ship’s departure world in this system' });
  }
  const own = builders.find(builder => builder.body.id === point.value.body);
  const people = own && makersAt(own.record, at, system.spec.elements);
  if (!own || !people?.spaceCapable) return failed({ kind: 'nothing-there', address: need.from, what: 'spacefaring makers at departure' });
  const asked = await atPlace(take, 'journeys', { address: need.from, moment: at });
  if (!asked.ok) return asked;
  const plan = await asked.value.plan({ to: need.to, mode: 'coast' });
  if (!plan.ok) return plan;
  const leg = plan.value;
  const first = leg.pieces[0], last = leg.pieces.at(-1), start = read(leg.start);
  if (!first || !last || !start.ok || !Number.isFinite(first.t0) || !Number.isFinite(last.t1) || last.t1 <= first.t0) {
    return failed({ kind: 'outside-law', law: 'ship flight', says: 'The journey needs a dated leg with a departure and an arrival.' });
  }
  let burnDeltaVMs = 0, peakMeanAccelerationMs2 = 0;
  for (const piece of leg.pieces) {
    if (piece.kind !== 'burn' || piece.by !== 'engine') continue;
    const durationS = piece.t1 - piece.t0;
    if (!(piece.dv >= 0 && Number.isFinite(piece.dv) && durationS > 0 && Number.isFinite(durationS))) {
      return failed({ kind: 'outside-law', law: 'ship flight', says: 'Every engine burn needs a finite duration and velocity change.' });
    }
    burnDeltaVMs += piece.dv;
    peakMeanAccelerationMs2 = Math.max(peakMeanAccelerationMs2, piece.dv / durationS);
  }
  if (!(burnDeltaVMs > 0 && Number.isFinite(burnDeltaVMs))) {
    return failed({ kind: 'part-not-in-yet', what: 'a journey with an engine burn budget' });
  }
  const { body } = own, departureM = body.radius + (leg.from.height ?? 0);
  const demand = {
    burnDeltaVMs, burnDurationS: burnDeltaVMs / peakMeanAccelerationMs2,
    surfaceLaunch: leg.from.how === 'ground', surfaceGravityMs2: gravity(body),
    sinkTempK: sinkTempForPlacementK(systemTotalStarLuminosityW(system), distanceFromPrimaryStarM(system, body), body, departureM),
  };
  const built = sizeShip(need, demand, people, at, imagined);
  if (!built.ok) return failed({ kind: 'outside-law', law: 'ship construction', says: describeSpaceWorkFault(built.error) });
  const departureMoment = start.value + steps(first.t0), arrivalMoment = start.value + steps(last.t1);
  if (!validMoment(String(arrivalMoment)) || !validMoment(String(departureMoment))) {
    return failed({ kind: 'outside-law', law: 'journey clock', says: 'The flight is outside the universe clock.' });
  }
  const departure = asked.value.at(leg, departureMoment);
  if (!departure.ok) return departure;
  const arrival = asked.value.at(leg, arrivalMoment);
  if (!arrival.ok) return arrival;
  return succeeded({ ...built.value, reference: leg.reference,
    departure: { ...departure.value, moment: departureMoment },
    arrival: { ...arrival.value, moment: arrivalMoment },
  });
}
