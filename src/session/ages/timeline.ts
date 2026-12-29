import { failed, succeeded, type Result } from '../../core/result';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { written } from '../../universe/time/clock';
import { elapsedGyr } from '../../universe/time/now';
import type { VerbAsk, VerbFault } from '../plug/contract';

export async function historyAsked({ args, address, moment, take }: VerbAsk): Promise<Result<object, VerbFault>> {
  const place = args[0] === 'universe' ? WHOLE_UNIVERSE : args[0] ?? address ?? WHOLE_UNIVERSE;
  const history = await take('history');
  if (!history.ok) return history;
  const found = await history.value.of({ address: place, moment });
  if (!found.ok) return found;
  const { dates, missing } = found.value;
  if (!dates) return failed({ kind: 'part-not-in-yet', what: 'a list of dated events at this place' });
  return succeeded({
    address: place,
    dates: dates.map(date => ({ ...date, moment: written(date.moment), fromNowGyr: elapsedGyr(date.moment - moment) })),
    missing,
  });
}
