import { failed, succeeded } from '../../core/result';
import type { Answer } from '../../universe/address/faces';
import { read, steps, validMoment, type Moment } from '../../universe/time/clock';
import type { AddressedJourney, Journeys } from './gives';
import type { FlightPoint, TransferLeg } from '../../makers/built/space-works/ship';

export function inspectTransfer(journeys: Journeys, journey: AddressedJourney): Answer<TransferLeg> {
  const first = journey.pieces[0], last = journey.pieces.at(-1), start = read(journey.start);
  if (!first || !last || !start.ok || !Number.isFinite(first.t0) || !Number.isFinite(last.t1) || last.t1 <= first.t0) {
    return failed({ kind: 'outside-law', law: 'ship flight', says: 'The journey needs a dated leg with a departure and an arrival.' });
  }
  let burnDeltaVMs = 0, peakMeanAccelerationMs2 = 0;
  for (const piece of journey.pieces) {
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
  const departureMoment = start.value + steps(first.t0), arrivalMoment = start.value + steps(last.t1);
  if (!validMoment(String(arrivalMoment)) || !validMoment(String(departureMoment))) {
    return failed({ kind: 'outside-law', law: 'journey clock', says: 'The flight is outside the universe clock.' });
  }
  const departure = journeys.at(journey, departureMoment);
  if (!departure.ok) return departure;
  const arrival = journeys.at(journey, arrivalMoment);
  if (!arrival.ok) return arrival;
  return succeeded({
    from: { bodyId: journey.from.world, heightM: journey.from.height, surface: journey.from.how === 'ground' },
    toBodyId: journey.to.world, reference: journey.reference, burnDeltaVMs, peakMeanAccelerationMs2,
    departure: { ...departure.value, moment: departureMoment },
    arrival: { ...arrival.value, moment: arrivalMoment },
    at(at: Moment): Answer<FlightPoint> {
      if (at < departureMoment || at > arrivalMoment) {
        return failed({ kind: 'outside-law', law: 'ship flight', says: 'Choose a moment during the orbital leg.' });
      }
      const fix = journeys.at(journey, at);
      return fix.ok ? succeeded({ ...fix.value, moment: at }) : fix;
    },
  });
}
