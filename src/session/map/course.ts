import { add, sub } from '../../core/math/vec';
import { parsecM } from '../../core/physics/constants';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import { itinerary } from '../../journey/trip/itinerary';
import type { TripOrder } from '../../journey/trip/order';
import { planTrip } from '../../journey/trip/plan';
import { legAt } from '../../journey/trip/sample';
import type { JourneyOrder } from '../../journey/ship/gives';
import type { Answer, Take } from '../../universe/address/faces';
import { holds, type PlaceKey } from '../../universe/address/place-key';
import { steps, type Moment } from '../../universe/time/clock';
import type { MapCourse, MapRoute } from './gives';

export async function courseOnMap(take: Take, moment: Moment, address: PlaceKey, from: PlaceKey, order: JourneyOrder, most: number): Promise<Answer<MapCourse>> {
  if (!holds(address, from)) return failed({ kind: 'nothing-there', address: from, what: 'a departure in this map' });
  const face = await take('journeys');
  if (!face.ok) return face;
  const result = await face.value.of({ address: from, moment });
  if (!result.ok) return result;
  const journeys = result.value, planned = await journeys.plan(order);
  if (!planned.ok) return planned;
  const journey = planned.value, first = journey.pieces[0]!, last = journey.pieces.at(-1)!;
  const arc = journeys.arc(journey, moment + steps(first.t0), moment + steps(last.t1), most);
  return arc.ok ? succeeded({ journey, path: { address: journey.reference, pointsM: arc.value } }) : arc;
}

export async function routeOnMap(take: Take, order: TripOrder, address: PlaceKey, originM: Vec3, most: number): Promise<Answer<MapRoute>> {
  if (!(Number.isSafeInteger(most) && most >= 2)) return failed({ kind: 'outside-law', law: 'route chart', says: 'Choose at least two points' });
  const planned = await planTrip(take, order);
  if (!planned.ok) return planned;
  const trip = planned.value;
  const pointsM = Array.from({ length: most }, (_, i): Vec3 => {
    const { leg, tS } = legAt(trip, trip.durationS * i / (most - 1)), point = leg.at(tS);
    return sub(add(point.positionM, trip.stars[point.star].atPc, parsecM), originM);
  });
  return succeeded({ itinerary: itinerary(trip), path: { address, pointsM } });
}
