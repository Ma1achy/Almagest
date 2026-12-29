import { failed, succeeded, type Result } from '../../core/result';
import { FarStars } from '../../search/distance/far';
import { specOf } from '../../search/find/match';
import { agesFace } from '../../universe/ages/addressed';
import type { StarPlace } from '../../universe/address';
import type { AnswerFault, UniverseAsked } from '../../universe/address/faces';
import { openCatalogue } from '../../universe/catalogue';
import { galaxiesOf } from '../../universe/census/causes';
import { cosmologyIn, specIn } from '../../universe/common';
import type { Address } from '../../universe/interface';
import type { Spec } from '../../universe/systems/record';
import { lawsAt, nowAt, timeLimitWords } from '../../universe/time/now';

export function catalogueAges({ seed, how }: UniverseAsked) {
  const sky = openCatalogue({ seed, causes: galaxiesOf(how) });
  const law = cosmologyIn(how), now = nowAt(how, 0n, law);
  const reference = now.ok
    ? succeeded({ stars: new FarStars(sky, seed, how, now.value), laws: lawsAt(how, now.value, law) })
    : now;
  function resolveStar(galaxy: Address, place: StarPlace, address: string): Result<Spec, AnswerFault> {
    if (!reference.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(reference.error) });
    const found = reference.value.stars.star(galaxy, place);
    return found
      ? succeeded(specIn(specOf(found), reference.value.laws))
      : failed({ kind: 'nothing-there', address, what: 'No star at that address in the recipe catalogue' });
  }
  return agesFace(sky, how, resolveStar);
}
