import { assert } from 'vitest';
import { USUAL_UNIVERSE } from '../../../../src/core/random/universe';
import { numberOf } from '../../../../src/names/number';
import { FieldSource } from '../../../../src/search/field/site';
import { Finder } from '../../../../src/search/find/match';
import { bodyAsked } from '../../../../src/search/place-asked';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { nowIn } from '../../../../src/universe/time/now';

export function starWithAir(): string {
  const source = new FieldSource(USUAL_UNIVERSE, NONE, nowIn(NONE, 0n));
  const field = source.far.field(HOME);
  assert(field, 'Find the opening galaxy for the world examples');
  const finder = new Finder(source.sky, USUAL_UNIVERSE);
  const star = field.ring([0, 0, 0], 0).find(star =>
    bodyAsked({ system: finder.system(star, HOME), flags: {}, args: [] }).ok);
  assert(star, 'Find a world with ground and air in the opening galaxy');
  const address = numberOf({ galaxy: HOME, star });
  assert(address, 'Number the star for the world examples');
  return address;
}
