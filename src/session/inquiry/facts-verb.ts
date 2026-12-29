import { succeeded } from '../../core/result';
import { addressed } from '../../names';
import type { VerbAsk } from '../plug/contract';

export async function factsVerb(ask: VerbAsk, explain: boolean) {
  const [raw = ask.address ?? '', what = ''] = ask.args;
  const address = addressed(raw);
  if (!address.ok) return address;
  const face = await ask.take('facts');
  if (!face.ok) return face;
  const found = await face.value.of({ address: address.value, moment: ask.moment });
  if (!found.ok) return found;
  const { why, ...data } = found.value;
  if (!explain) return succeeded(data);
  const chain = why(what.toLowerCase());
  return chain.ok ? succeeded({ ...data, steps: chain.value }) : chain;
}
