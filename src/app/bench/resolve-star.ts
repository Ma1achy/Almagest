import { FarStars } from '../../search/far';
import type { Sky } from '../../universe/catalogue';
import type { Common } from '../../universe/common';
import { nowIn } from '../../universe/now';
import type { UniversePlace } from './places';

type Catalogue = Pick<Sky, 'recordNow'>;
const fields = new WeakMap<Catalogue, { key: string; stars: FarStars }>();

export function resolveStar(place: UniversePlace, sky: Catalogue, how: Common) {
  const { galaxy, star } = place.where;
  if (!star) return null;
  const now = nowIn(how, place.moment);
  const key = JSON.stringify([place.seed, now.eta, how]);
  let field = fields.get(sky);
  if (field?.key !== key) {
    field = { key, stars: new FarStars(sky, place.seed, how, now) };
    fields.set(sky, field);
  }
  const resolved = field.stars.star(galaxy, star.in);
  return resolved?.seed === star.seed ? resolved : null;
}
