import type { Result } from '../../../core/result';
import type { AnswerFault, Face, FaceName, Faces, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';

type Reading<F> = F extends Face<infer T> ? T : never;

export async function atPlace<F extends FaceName>(take: Take, name: F, place: PlaceAsked): Promise<Result<Reading<Faces[F]>, AnswerFault>> {
  const taken = await take(name);
  if (!taken.ok) return taken;
  return (taken.value as Face<Reading<Faces[F]>>).of(place);
}

export interface WorldAsked extends UniverseAsked { readonly address: PlaceAsked['address']; readonly ticks: string }
export const worldOf = ({ seed, how, address, ticks }: WorldAsked) => ({ universe: { seed, how }, address, ticks });
