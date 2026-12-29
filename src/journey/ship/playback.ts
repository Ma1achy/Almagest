import { facing, qinv, scale, unit } from '../../core/math/vec';
import { parsecM } from '../../core/physics/constants';
import { convert, convertVector, positionAt } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import type { Visit } from '../../session/plug/contract';
import type { Answer } from '../../universe/address/faces';
import { read, type Moment } from '../../universe/time/clock';
import type { AddressedJourney, FlightFramesAt, JourneyFix, Journeys } from './gives';

export interface JourneyVisit extends Visit { readonly flightFramesAt: FlightFramesAt }

export function canRide(visit?: Visit): visit is JourneyVisit {
  return !!visit && 'flightFramesAt' in visit && typeof visit.flightFramesAt === 'function';
}

export async function rideJourney(journeys: Journeys, journey: AddressedJourney, when: Moment, visit: JourneyVisit): Promise<Answer<JourneyFix>> {
  const fix = journeys.at(journey, when);
  if (!fix.ok) return fix;
  const { address, moment, positionM, look, up } = fix.value;
  const date = read(moment);
  if (!date.ok) return failed({ kind: 'outside-law', law: 'journey clock', says: date.error.message });
  const frames = await visit.flightFramesAt({ address, moment: date.value });
  if (!frames.ok) return frames;
  const { reference, scene } = frames.value;
  const at = positionAt(reference, scale(positionM, 1 / (reference.unitPc * parsecM)));
  const flyPos = convert(at, scene).offset;
  const ahead = unit(convertVector(look, reference, scene)), down = unit(convertVector(scale(up, -1), reference, scene));
  const camera = { ...visit.camera(), mode: 'fly' as const, winding: 1, flyPos, flyQuat: qinv(facing(ahead, down)),
    place: { at, flyPos }, aim: undefined, flyVel: undefined, goToFlight: null };
  visit.setMoment(date.value);
  visit.look(camera);
  return succeeded(fix.value);
}
