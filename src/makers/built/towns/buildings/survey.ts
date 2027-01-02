import { failed, succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import type { TownSurvey } from '../../settlements/town/survey';
import type { WorldPeopleRecord } from '../../settlements/people';

export interface SurveyedPlace extends TownSurvey { readonly record: WorldPeopleRecord; readonly world: PlaceAsked }

export async function surveyAt(take: Take, asked: PlaceAsked, segment: '/bldg/' | '/work/'): Promise<Answer<SurveyedPlace>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body || !parts.value.thing?.includes(segment)) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a building address from a town plan' });
  }
  const { galaxy, star, body } = parts.value;
  const world = { address: placeKey({ galaxy, star, body }), moment: asked.moment };
  const peopleFace = await take('peoples');
  if (!peopleFace.ok) return peopleFace;
  const people = await peopleFace.value.of(world);
  if (!people.ok) return people;

  const address = asked.address.slice(0, asked.address.lastIndexOf(segment));
  const survey = await people.value.town?.(address);
  if (!survey) return failed({ kind: 'part-not-in-yet', what: 'dated town plots' });
  return survey.ok ? succeeded({ record: people.value.people, world, ...survey.value }) : survey;
}
