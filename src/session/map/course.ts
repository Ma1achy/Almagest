import { failed, succeeded } from '../../core/result';
import type { JourneyOrder } from '../../journey/ship/gives';
import type { Answer, Take } from '../../universe/address/faces';
import { holds, type PlaceKey } from '../../universe/address/place-key';
import { steps, type Moment } from '../../universe/time/clock';
import type { MapCourse } from './gives';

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
