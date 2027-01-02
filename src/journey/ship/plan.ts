import { facing, sub, unit } from '../../core/math/vec';
import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { StarSystem } from '../../universe/systems/record';
import { steps, validMoment, written } from '../../universe/time/clock';
import { landFromOrbit } from '../arrival/from-orbit';
import type { AddressedJourney, JourneyOrder, LocateCourse } from './gives';
import { thrustAt, thrustLeg, warpLeg } from './powered';
import { ways } from './ride';

export async function planJourney(asked: PlaceAsked, order: JourneyOrder, take: Take, imagined: boolean, system?: StarSystem, locate?: LocateCourse): Promise<Answer<AddressedJourney>> {
  const from = placeParts(asked.address), to = placeParts(order.to);
  if (!from.ok || !to.ok) return failed({ kind: 'nothing-there', address: from.ok ? order.to : asked.address, what: 'a journey endpoint' });
  if (order.mode === 'warp' && !imagined) return failed({ kind: 'outside-law', law: 'warp', says: 'Enable imagined laws to plan a warp' });
  if (order.mode !== 'coast') {
    if (!locate) return failed({ kind: 'part-not-in-yet', what: 'dated flight coordinates for both endpoints' });
    const endpoints = await locate(asked, order.to);
    if (!endpoints.ok) return endpoints;
    const { reference, fromM, toM } = endpoints.value;
    const leg = order.mode === 'burn' ? thrustLeg(reference, fromM, toM, order.accelerationMps2, 0) : warpLeg(reference, fromM, toM, order.durationS, 0);
    if (!leg.ok) return leg;
    const piece = leg.value, q = facing(unit(sub(toM, fromM)), [0, 0, 1]);
    if (!validMoment(written(asked.moment + steps(piece.t1)))) return failed({ kind: 'outside-law', law: 'journey clock', says: 'The course ends beyond the universe clock' });
    const dv = piece.kind === 'thrust' ? piece.accelerationMps2 * thrustAt(piece, piece.t1).aboard : 0;
    return succeeded({ version: 1, system: reference, reference, start: written(asked.moment), worlds: 'true', kind: order.mode,
      from: { world: from.value.body ?? '', address: asked.address, how: 'point' }, to: { world: to.value.body ?? '', address: order.to, how: 'point' },
      dv, budget: null, pieces: [piece], events: [], pace: { step: piece.t1, rates: [1, 1, 1, 1] },
      gaze: { step: piece.t1, at: [q, q, q, q], lens: Array.from({ length: 4 }, () => .7) } });
  }
  const { galaxy, star, body } = from.value;
  const reference = placeKey({ galaxy, star });
  if (!star || !to.value.star || reference !== placeKey({ galaxy: to.value.galaxy, star: to.value.star })) {
    return failed({ kind: 'outside-law', law: 'orbital transfer', says: 'Choose two orbits in one star system for a coast' });
  }
  if (from.value.ground || to.value.ground || from.value.thing || to.value.thing) {
    return failed({ kind: 'part-not-in-yet', what: 'a chosen launch, touchdown or docking point' });
  }
  if (!system) return failed({ kind: 'part-not-in-yet', what: 'the system at departure' });
  const origin = system.bodies.find(b => b.id === body), target = system.bodies.find(b => b.id === to.value.body);
  if (!origin || !target) return failed({ kind: 'nothing-there', address: origin ? order.to : asked.address, what: 'a world to orbit' });
  const options = ways(system, asked.moment, origin.id, origin.radius, target.id);
  const best = options.sort((a, b) => a.journey.dv - b.journey.dv)[0];
  if (!best) return failed({ kind: 'outside-law', law: 'orbital transfer', says: 'No clear transfer found between these worlds' });
  const eyeHeightM = order.eyeHeightM ?? 1.7;
  if (order.land && !(eyeHeightM > 0 && Number.isFinite(eyeHeightM))) return failed({ kind: 'outside-law', law: 'landing', says: 'Choose a positive eye height in metres' });
  const offered = order.land ? await landFromOrbit(best, system, order.to, take, eyeHeightM) : succeeded(best.journey);
  if (!offered.ok) return offered;
  const journey = offered.value;
  return succeeded({ ...journey, reference, from: { ...journey.from, address: asked.address }, to: { ...journey.to, address: order.to } });
}
