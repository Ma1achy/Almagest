import { steps, written } from '../../universe/time/clock';
import { saved } from './order';
import type { Trip } from './plan';

export const itinerary = (trip: Trip) => ({
  departs: written(trip.order.departMoment), arrives: written(trip.order.departMoment + steps(trip.durationS)),
  durationS: trip.durationS, aboardS: trip.aboardS, saved: saved(trip.order),
  legs: trip.legs.map(leg => ({
    kind: leg.kind, says: leg.says, starts: written(trip.order.departMoment + steps(leg.startS)), durationS: leg.durationS, aboardS: leg.aboardS,
    burns: leg.burns.map(burn => ({ ...burn, atS: burn.atS + leg.startS })),
    passes: leg.passes.map(pass => ({ ...pass, atS: pass.atS + leg.startS })),
  })),
});
