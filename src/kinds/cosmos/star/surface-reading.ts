import { failed, succeeded } from '../../../core/result';
import type { Answer, Faces, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { StarNow } from '../../../makers/cosmos/magnetism/star/gives';
import { starSurface, type StarEnvironment, type StarSurface } from './sampled/skin';
import { starWind } from './sampled/wind';

export interface StellarSurface extends StarNow, Omit<StarSurface, 'skin'> {
  readonly activity: StarEnvironment['activity'];
  readonly radiusM: number;
  readonly dipoleT: number;
}

export function stellarSurfaces(take: Take): Faces['stars'] {
  return { of: asked => stellarSurface(take, asked) };
}

export async function stellarSurface(take: Take, asked: PlaceAsked): Promise<Answer<StellarSurface>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a catalogue star' });
  const { galaxy, star } = parts.value;
  let body = parts.value.body;
  if (!body) {
    const ages = await take('ages');
    if (!ages.ok) return ages;
    const dated = await ages.value.of(asked);
    if (!dated.ok) return dated;
    if (!dated.value.body || dated.value.body.kind !== 'star')
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a star at this date' });
    body = dated.value.body.id;
  }
  const field = await take('magnetism');
  if (!field.ok) return field;
  const address = placeKey({ galaxy, star, body });
  const environment = await field.value.of({ address, moment: asked.moment });
  if (!environment.ok) return environment;
  if (environment.value.kind !== 'star') return failed({ kind: 'nothing-there', address, what: 'a stellar surface' });
  const { activity, field: model } = environment.value;
  return succeeded({
    ...starSurface(environment.value, asked.moment),
    wind: starWind(environment.value, asked.moment),
    activity,
    pole: model.dipoleAxis,
    radiusM: model.radiusM,
    dipoleT: model.surfaceEquatorialDipoleT,
  });
}
