import { failed, succeeded, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { read, steps, written } from '../../universe/time/clock';
import type { JourneyOrder } from './gives';
import { canRide, rideJourney } from './playback';
import { span } from './record';

const use = (say: string): Result<never, Extract<VerbFault, { kind: 'usage' }>> => failed({ kind: 'usage', say });

export async function journeyVerb({ args, flags, moment, take, visit }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action, from, to] = args;
  if (!from || !to || !['plan', 'at', 'arc', 'ride'].includes(action ?? '')) return use('Use journey plan, at, arc or ride with two place keys');
  if (action === 'ride' && !canRide(visit)) return failed({ kind: 'part-not-in-yet', what: 'journey playback in the bare camera' });
  const departure = flags.depart === undefined ? succeeded(moment) : read(flags.depart);
  if (!departure.ok) return use(departure.error.message);
  const mode = flags.mode ?? 'coast';
  let order: JourneyOrder;
  switch (mode) {
    case 'coast': order = { to, mode, land: flags.land !== undefined }; break;
    case 'burn': {
      const accelerationMps2 = Number(flags.push);
      if (!(accelerationMps2 > 0 && Number.isFinite(accelerationMps2))) return use('Give a positive --push in m/s²');
      order = { to, mode, accelerationMps2 };
      break;
    }
    case 'warp': {
      const durationS = Number(flags.duration);
      if (!(durationS > 0 && Number.isFinite(durationS))) return use('Give a positive --duration in seconds');
      order = { to, mode, durationS };
      break;
    }
    default: return use('Choose coast, burn or warp');
  }
  const face = await take('journeys');
  if (!face.ok) return face;
  const opened = await face.value.of({ address: from, moment: departure.value });
  if (!opened.ok) return opened;
  const journeys = opened.value, plan = await journeys.plan(order);
  if (!plan.ok) return plan;
  const journey = plan.value, [a, b] = span(journey), start = departure.value + steps(a), end = departure.value + steps(b);
  if (action === 'at' || action === 'ride') {
    const when = flags.at === undefined ? succeeded(end) : read(flags.at);
    if (!when.ok) return use(when.error.message);
    return action === 'ride' && canRide(visit) ? rideJourney(journeys, journey, when.value, visit) : journeys.at(journey, when.value);
  }
  if (action === 'arc') return journeys.arc(journey, start, end, Number(flags.most ?? 160));
  const arrival = journeys.at(journey, end);
  if (!arrival.ok) return arrival;
  return succeeded({ journey, departure: written(start), arrival: arrival.value });
}
