import { failed, succeeded } from '../../../../core/result';
import type { Answer, Faces, PlaceAsked } from '../../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import { bodyOf, stars } from '../../../../universe/systems/record';
import { starHostFromSystem, type StarHost } from './host';

export async function catalogueHost(
  ages: Faces['ages'], magnetism: Faces['magnetism'], asked: PlaceAsked, place: PlaceParts,
): Promise<Answer<StarHost | null>> {
  const dated = await ages.of({ ...asked, address: placeKey({ galaxy: place.galaxy, star: place.star }) });
  if (!dated.ok) return dated;
  const day = dated.value.system;
  if (!day) return failed({ kind: 'part-not-in-yet', what: 'the star system at this date' });
  const star = place.body ? bodyOf(day.system, place.body) : stars(day.system)[0];
  if (place.body && star?.kind !== 'star') return failed({ kind: 'nothing-there', what: 'a star', address: asked.address });
  if (!star || star.gone || star.compact || star.fed || star.make === 'hole' || star.temperature <= 0) return succeeded(null);
  const address = placeKey({ galaxy: place.galaxy, star: place.star, body: star.id });
  const magnetic = await magnetism.of({ ...asked, address });
  if (!magnetic.ok) return magnetic;
  if (magnetic.value.kind !== 'star') return failed({ kind: 'nothing-there', what: 'a stellar magnetic field', address });
  const { activity, field } = magnetic.value;
  const system = { ...day.system, spec: { ...day.system.spec, age: day.ageGyr } };
  return succeeded(starHostFromSystem(system, star.id, {
    // source: 1 T = 10,000 G.
    magneticDipoleG: field.surfaceEquatorialDipoleT * 1e4,
    spotCoverShare: activity.spotCoverShare,
  }));
}
