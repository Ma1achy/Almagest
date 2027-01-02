import { BoundedMap } from '../../core/memory/cache';
import { placeKey } from '../../universe/address/place-key';
import { failed, succeeded, type Result } from '../../core/result';
import { catalogueStar } from '../../search/distance/reading';
import { keyOf } from '../../universe/rows';
import { referenceAt, STELLAR_REFERENCES } from '../../search/distance/notes';
import { readStar } from '../../search/distance/service';
import { pastHere } from './past';
import { specOf } from '../../search/find/match';
import { lifeOfSystem } from '../../universe/ages/system';
import { stars } from '../../universe/systems/record';
import { agesFace, type StarReference } from '../../universe/ages/addressed';
import type { StarPlace } from '../../universe/address';
import type { Answer, AnswerFault, PlaceAsked, UniverseAsked } from '../../universe/address/faces';
import type { CatalogueStar } from '../../universe/ages/gives';
import { cosmologyIn, specIn } from '../../universe/common';
import { readGalaxyAge } from '../../universe/catalogue/read';
import { galaxiesOf } from '../../universe/census/causes';
import type { Address } from '../../universe/interface';
import { lawsAt, nowAt, timeLimitWords } from '../../universe/time/now';

export function catalogueAges({ seed, how }: UniverseAsked) {
  const law = cosmologyIn(how);
  const references = new BoundedMap<string, Promise<Result<StarReference, AnswerFault>>>(STELLAR_REFERENCES);
  function resolveStar(galaxy: Address, place: StarPlace, moment: PlaceAsked['moment']): Promise<Result<StarReference, AnswerFault>> {
    const name = keyOf(galaxy);
    const address = placeKey({ galaxy: name, star: place });
    const referenceMoment = referenceAt(place, moment);
    const key = JSON.stringify([address, String(referenceMoment)]);
    const pending = references.getOrMake(key, () => openStar(name, address, referenceMoment).then(answer => {
      if (!answer.ok && references.peek(key) === pending) references.delete(key);
      return answer;
    }));
    return pending;
  }
  async function openStar(name: string, address: string, referenceMoment: PlaceAsked['moment']): Promise<Result<StarReference, AnswerFault>> {
    const now = nowAt(how, referenceMoment, law);
    if (!now.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) });
    const found = await readStar({ seed, how, address, moment: referenceMoment });
    if (!found.ok) return found;
    const { unitPc, star } = found.value;
    const row = catalogueStar(name, unitPc, star);
    const spec = specIn({ ...specOf(star), mass: row.massSun }, lawsAt(how, now.value, law));
    const past = await pastHere({ seed, how }, spec);
    if (!past.ok) return past;
    let life: ReturnType<typeof lifeOfSystem> | undefined;
    return succeeded({ spec, referenceMoment, async catalogueAt(moment: PlaceAsked['moment']): Promise<Answer<CatalogueStar>> {
      if (moment === referenceMoment) return succeeded(row);
      life ??= lifeOfSystem(spec);
      const primary = stars(life.today)[0]!;
      const track = life.trackAt(primary, moment - referenceMoment);
      if (track.ageGyr === spec.age) return succeeded(row);
      const { progenitorMassSun: _before, ...identity } = row;
      return succeeded({
        ...identity, ageGyr: track.ageGyr, massSun: track.massSuns, lightLsunR: track.redLightSuns,
        ...track.kind === 'what-is-left' && { progenitorMassSun: track.initialMassSuns },
      });
    } });
  }
  return agesFace((address, moment) =>
    readGalaxyAge({ seed, causes: galaxiesOf(how), address, how, moment }), how, resolveStar);
}
