import { failed, succeeded, type Result } from '../../core/result';
import type { BodyEnvironment } from '../../makers/cosmos/magnetism/face';
import type { AnswerFault, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../universe/address/place-key';
import type { StarSystem } from '../../universe/systems/record';

export interface VisitAsked { readonly take: Take; readonly address: string | null; readonly moment: PlaceAsked['moment'] }
export type Wanted = 'body' | 'star';

function named(system: StarSystem, word: string): string | undefined {
  const key = word.toLowerCase();
  return (system.bodies.find(body => body.id.toLowerCase() === key) ?? system.bodies.find(body => body.name.toLowerCase() === key))?.id;
}

export async function addressAsked({ take, address, moment }: VisitAsked, word: string | undefined, wanted: Wanted): Promise<Result<PlaceKey | undefined, AnswerFault>> {
  const parts = placeParts(address ?? '');
  if (!parts.ok || !parts.value.star) return succeeded(undefined);
  const { galaxy, star, body } = parts.value;
  if (word === undefined && body && wanted === 'body') return succeeded(placeKey({ galaxy, star, body }));
  const births = await take('births');
  if (!births.ok) return births;
  const birth = await births.value.of({ address: placeKey({ galaxy, star }), moment });
  if (!birth.ok) return birth;
  const { system } = birth.value;
  const id = word === undefined ? system.bodies.find(({ kind }) => kind === 'star')?.id : named(system, word);
  return succeeded(id && placeKey({ galaxy, star, body: id }));
}

export async function environmentAsked(visit: VisitAsked, word: string | undefined, wanted: Wanted): Promise<Result<BodyEnvironment | undefined, AnswerFault>> {
  const address = await addressAsked(visit, word, wanted);
  if (!address.ok) return address;
  if (address.value === undefined) return succeeded(undefined);
  const magnetism = await visit.take('magnetism');
  return magnetism.ok ? magnetism.value.of({ address: address.value, moment: visit.moment }) : failed(magnetism.error);
}
