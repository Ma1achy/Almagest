import { placeKey } from '../../universe/address/place-key';
import { failed, succeeded, type Result } from '../../core/result';
import { catalogueStar } from '../../search/distance/reading';
import { keyOf } from '../../universe/rows';
import { readStar } from '../../search/distance/service';
import { specOf } from '../../search/find/match';
import { agesFace, type StarReference } from '../../universe/ages/addressed';
import type { StarPlace } from '../../universe/address';
import type { AnswerFault, UniverseAsked } from '../../universe/address/faces';
import { openCatalogue } from '../../universe/catalogue';
import { galaxiesOf } from '../../universe/census/causes';
import { cosmologyIn, specIn } from '../../universe/common';
import type { Address } from '../../universe/interface';
import { lawsAt, nowAt, timeLimitWords } from '../../universe/time/now';

export function catalogueAges({ seed, how }: UniverseAsked) {
  const sky = openCatalogue({ seed, causes: galaxiesOf(how) });
  const law = cosmologyIn(how), now = nowAt(how, 0n, law);
  async function resolveStar(galaxy: Address, place: StarPlace): Promise<Result<StarReference, AnswerFault>> {
    if (!now.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) });
    const name = keyOf(galaxy);
    const address = placeKey({ galaxy: name, star: place });
    const found = await readStar({ seed, how, address, moment: 0n });
    if (!found.ok) return found;
    const { unitPc, star } = found.value;
    const row = catalogueStar(name, unitPc, star);
    const spec = specIn({ ...specOf(star), mass: row.massSun }, lawsAt(how, now.value, law));
    return succeeded({ spec, async catalogueAt(moment: bigint) {
      if (moment === 0n) return succeeded(row);
      const dated = await readStar({ seed, how, address, moment });
      return dated.ok ? succeeded(catalogueStar(name, dated.value.unitPc, dated.value.star)) : dated;
    } });
  }
  return agesFace(sky, how, resolveStar);
}
