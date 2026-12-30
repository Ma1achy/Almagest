import { failed, succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { historyOf } from './people/history';

interface HistoryAsk {
  readonly address: string | null;
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly take: Take;
}

export async function settlementsHistory({ address, flags, moment, take }: HistoryAsk): Promise<Answer<unknown>> {
  const world = flags.address ?? address;
  if (!world) return failed({ kind: 'outside-law', law: 'settlements', says: 'Give a world address with --address.' });
  const face = await take('peoples');
  if (!face.ok) return face;
  const read = await face.value.of({ address: world, moment });
  if (!read.ok) return read;
  const { people } = read.value;
  return succeeded({ address: people.bodyAddress, dates: historyOf(people) });
}
