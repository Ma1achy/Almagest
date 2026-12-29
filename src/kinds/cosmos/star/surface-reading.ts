import { failed, succeeded } from '../../../core/result';
import type { Answer, Faces, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { StarNow } from '../../../makers/cosmos/magnetism/star/gives';
import type { BodyEnvironment } from '../../../makers/cosmos/magnetism/face';

type SurfaceSamplers = Pick<StarNow, 'skin' | 'wind'>;
type StellarEnvironment = Extract<BodyEnvironment, { kind: 'star' }> & { readonly surface?: SurfaceSamplers };

export interface StellarSurface extends StarNow {
  readonly activity: StellarEnvironment['activity'];
  readonly radiusM: number;
  readonly dipoleT: number;
  readonly surfaceSampling: boolean;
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
  const { activity, field: model, surface } = environment.value as StellarEnvironment;
  return succeeded({
    activity,
    pole: model.dipoleAxis,
    radiusM: model.radiusM,
    dipoleT: model.surfaceEquatorialDipoleT,
    surfaceSampling: surface !== undefined,
    skin: spot => surface ? surface.skin(spot) : failed({ kind: 'part-not-in-yet', what: 'stellar surface samples at this size' }),
    wind: distanceM => surface ? surface.wind(distanceM) : failed({ kind: 'part-not-in-yet', what: 'the star’s wind at this distance' }),
  });
}
