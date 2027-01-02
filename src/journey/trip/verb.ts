import { failed, succeeded, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { read, steps } from '../../universe/time/clock';
import { itinerary } from './itinerary';
import { APPROACH_S, flight, watchedS } from './flight';
import { legAt, tripAt } from './sample';
import { planTrip } from './plan';
import flights from './flights.json';
import { restored, saved, shipPushMps2, spotOf, stopOf, stopsOf, type TripOrder } from './order';

const use = (say: string): Result<never, Extract<VerbFault, { kind: 'usage' }>> => failed({ kind: 'usage', say });
const kept: Readonly<Record<string, object>> = flights;
const ACTIONS = ['plan', 'at', 'arc', 'save', 'why', 'ride'];

function orderOf({ args, flags, moment }: VerbAsk): Result<TripOrder, Extract<VerbFault, { kind: 'usage' }>> {
  const [, first, second] = args;
  if (first?.startsWith('{')) return restored(first);
  if (first && !second && Object.hasOwn(kept, first)) return restored(JSON.stringify(kept[first]));
  if (!first || !second) return use('Give a departure and a destination, a saved route, or one of: ' + Object.keys(kept).join(', '));
  const from = stopOf(first), to = stopOf(second);
  if (!from.ok) return from;
  if (!to.ok) return to;
  const pad = flags.pad === undefined ? undefined : spotOf(flags.pad);
  if (pad && !pad.ok) return pad;
  const via = stopsOf(flags.via === undefined ? [] : flags.via.split(';'));
  if (!via.ok) return via;
  const depart = flags.depart === undefined ? undefined : read(flags.depart);
  if (depart && !depart.ok) return use(depart.error.message);
  const pushMps2 = flags.push === undefined ? shipPushMps2() : Number(flags.push);
  return succeeded({ from: from.value, ...via.value.length && { via: via.value }, to: to.value, ...pad && { pad: pad.value }, pushMps2, departMoment: depart?.value ?? moment });
}

export async function routeVerb(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const { args, flags, moment, take } = ask, [action] = args;
  if (!ACTIONS.includes(action ?? '')) return use('Use route plan, at, arc, save, why or ride');
  if (action === 'ride' && !ask.visit) return failed({ kind: 'part-not-in-yet', what: 'a picture to fly in' });
  const order = orderOf(ask);
  if (!order.ok) return order;
  if (action === 'save') return succeeded(saved(order.value));
  const trip = await planTrip(take, order.value);
  if (!trip.ok) return trip;
  if (action === 'plan') return succeeded(itinerary(trip.value));
  if (action === 'ride') {
    const watchS = Number(flags.watch ?? 0);
    if (!(watchS >= -APPROACH_S && watchS <= watchedS(trip.value))) return use(`Give --watch between ${-APPROACH_S} and ${watchedS(trip.value)} seconds`);
    return flight(ask.visit!, trip.value)(watchS);
  }
  const at = flags.at === undefined ? succeeded(moment) : read(flags.at);
  if (!at.ok) return use(at.error.message);
  if (action === 'at') return tripAt(trip.value, at.value);
  if (action === 'why') {
    const { leg } = legAt(trip.value, Number(at.value - order.value.departMoment) / Number(steps(1)));
    return succeeded({ leg: leg.kind, says: leg.says, burns: leg.burns, passes: leg.passes });
  }
  const most = Number(flags.most ?? 160);
  if (!(Number.isSafeInteger(most) && most >= 2)) return use('Give at least two points');
  return succeeded(Array.from({ length: most }, (_, i) => {
    const { leg, tS } = legAt(trip.value, trip.value.durationS * i / (most - 1)), point = leg.at(tS);
    return { leg: leg.kind, atS: leg.startS + tS, star: trip.value.stars[point.star].address, positionM: point.positionM };
  }));
}
