import { failed, succeeded } from '../../../core/result';
import type { VerbAsk } from '../../../session/plug/contract';
import type { Answer } from '../../../universe/address/faces';
import { historyOf } from './people/history';

export async function settlementsHistory({ address, flags, moment, take }: Pick<VerbAsk, 'address' | 'flags' | 'moment' | 'take'>): Promise<Answer<unknown>> {
  const world = flags.address ?? address;
  if (!world) return failed({ kind: 'outside-law', law: 'settlements', says: 'Give a world address with --address.' });
  const face = await take('peoples');
  if (!face.ok) return face;
  const read = await face.value.of({ address: world, moment });
  if (!read.ok) return read;
  const { people } = read.value;
  return succeeded({ address: people.bodyAddress, dates: historyOf(people) });
}
