import { failed, succeeded, type Result } from '../../core/result';
import type { AnswerFault, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { bodyOf, type Body, type StarSystem } from '../../universe/systems/record';

export async function bodyAsked(take: Take, asked: PlaceAsked): Promise<Result<{ body: Body; system: StarSystem }, AnswerFault>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.star || !parts.value.body) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'body' });
  }
  const births = await take('births');
  if (!births.ok) return births;
  const { galaxy, star, body: bodyId } = parts.value;
  const birth = await births.value.of({ address: placeKey({ galaxy, star }), moment: asked.moment });
  if (!birth.ok) return birth;
  const body = bodyOf(birth.value.system, bodyId);
  if (!body) return failed({ kind: 'nothing-there', address: asked.address, what: 'body' });
  const formed = birth.value.system;
  const system = { ...formed, spec: { ...formed.spec, age: birth.value.ageMyr / 1000 } };
  return succeeded({ system, body });
}
