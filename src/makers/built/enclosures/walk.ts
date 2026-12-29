import { failed, succeeded } from '../../../core/result';
import type { Answer, Spot, Take } from '../../../universe/address/faces';
import { YEAR_STEPS } from '../../../universe/time/clock';
import type { PlaceConditions } from '../../life/biospheres/habitat/conditions';
import type { Crossing } from '../anywhere/deck';
import { stoppedAt } from './power';
import type { Enclosure } from './gives';

type Walk = Pick<Enclosure, 'address' | 'moment' | 'power' | 'settlement' | 'interior'> & {
  readonly copy: number;
  readonly omegaRadS?: number;
  readonly conditions: PlaceConditions;
  readonly trace: readonly Crossing[];
};

export function walkThrough(place: Enclosure, spot: Spot, copy: number): Answer<Walk> {
  if (!place.walk) return failed({ kind: 'part-not-in-yet', what: 'the interior route of this enclosure' });
  const trace = place.walk(spot, copy);
  if (!trace.ok) return trace;
  const conditions = place.conditions(spot);
  if (!conditions.ok) return conditions;
  const { address, moment, settlement, interior, power } = place;
  const omegaRadS = interior && (copy % 2 ? -interior.omegaRadS : interior.omegaRadS);
  return succeeded({ address, moment, copy, omegaRadS, power, settlement, interior, conditions: conditions.value, trace: trace.value });
}

export async function compareWalks(take: Take, place: Enclosure, spot: Spot, copy: number): Promise<Answer<unknown>> {
  const { address, settlement, power } = place;
  const left = stoppedAt(power, settlement?.left);
  if (left === undefined) return failed({ kind: 'part-not-in-yet', what: 'a dated departure or power cut at this enclosure' });
  const face = await take('enclosures');
  if (!face.ok) return face;
  const before = await face.value.of({ address, moment: left - 1n });
  if (!before.ok) return before;
  if (!before.value.working || !before.value.settlement?.people)
    return failed({ kind: 'nothing-there', address, what: 'inhabitants immediately before the recorded departure' });
  const alive = walkThrough(before.value, spot, copy);
  if (!alive.ok) return alive;
  // source: enclosure proof interval, five Julian centuries after the departure.
  const later = await face.value.of({ address, moment: left + 500n * YEAR_STEPS });
  if (!later.ok) return later;
  const after = walkThrough(later.value, spot, copy);
  return after.ok ? succeeded({ left, alive: alive.value, after: after.value }) : after;
}
