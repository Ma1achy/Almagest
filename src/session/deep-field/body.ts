import { failed, succeeded, type Result } from '../../core/result';
import type { AnswerFault, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { bodyOf, type Body, type StarSystem } from '../../universe/systems/record';
import { systemWithAge } from '../../universe/systems/dated';
import { dearWait } from '../../core/tape/dear';
import { pieceIn, pieceNamed } from './small/body';

export async function bodyAsked(take: Take, asked: PlaceAsked): Promise<Result<{ body: Body; system: StarSystem; today: StarSystem }, AnswerFault>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.star || !parts.value.body) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'body' });
  }
  const births = await dearWait('the code of births', asked.address, take('births'));
  if (!births.ok) return births;
  const { galaxy, star, body: bodyId, thing } = parts.value, at = { address: placeKey({ galaxy, star }), moment: asked.moment };
  const birth = await dearWait('the star and its birth', at.address, births.value.of(at));
  if (!birth.ok) return birth;
  let body = thing === undefined ? bodyOf(birth.value.system, bodyId) : undefined;
  if (thing !== undefined) {
    const small = await take('small-bodies');
    if (!small.ok) return small;
    const debris = await small.value.of(at);
    if (!debris.ok) return debris;
    const piece = pieceNamed(debris.value, bodyId, thing);
    if (piece && !piece.ok) return piece;
    body = piece && pieceIn(birth.value.system, piece.value);
  }
  if (!body) return failed({ kind: 'nothing-there', address: asked.address, what: 'body' });
  const system = systemWithAge(birth.value.system, birth.value.ageMyr / 1000);
  return succeeded({ system, body, today: birth.value.system });
}
