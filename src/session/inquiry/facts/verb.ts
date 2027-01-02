import { succeeded } from '../../../core/result';
import { addressed } from '../../../names';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { VerbAsk } from '../../plug/contract';
import type { Facts, FactStep } from '../gives';
import { askOf } from './step';

type ReadFacts = Omit<Facts, 'why'>;
export type ExplainedFacts = ReadFacts & { readonly steps: readonly FactStep[] };

export function readFacts(take: Take, asked: PlaceAsked, explain: string): Promise<Answer<ExplainedFacts>>;
export function readFacts(take: Take, asked: PlaceAsked, explain?: string): Promise<Answer<ReadFacts | ExplainedFacts>>;
export async function readFacts(take: Take, asked: PlaceAsked, explain?: string): Promise<Answer<ReadFacts | ExplainedFacts>> {
  const found = await askOf(take, 'facts', asked);
  if (!found.ok) return found;
  const { why, ...data } = found.value;
  if (explain === undefined) return succeeded(data);
  const chain = why(explain.toLowerCase());
  return chain.ok ? succeeded({ ...data, steps: chain.value }) : chain;
}

export async function factsVerb(ask: VerbAsk, explain: boolean) {
  const [raw = ask.address ?? '', what = ''] = ask.args;
  const address = addressed(raw);
  if (!address.ok) return address;
  return readFacts(ask.take, { address: address.value, moment: ask.moment }, explain ? what : undefined);
}
