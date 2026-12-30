import { BoundedMap } from '../../core/memory/cache';
import { placeKey } from '../../universe/address/place-key';
import { failed, succeeded, type Result } from '../../core/result';
import { skyAt } from '../../search/distance/addressed';
import { catalogueStar } from '../../search/distance/reading';
import { keyOf } from '../../universe/rows';
import { readStar } from '../../search/distance/service';
import { specOf } from '../../search/find/match';
import { lifeOfSystem } from '../../universe/ages/system';
import { stars } from '../../universe/systems/record';
import { agesFace, type StarReference } from '../../universe/ages/addressed';
import type { StarPlace } from '../../universe/address';
import type { Answer, AnswerFault, UniverseAsked } from '../../universe/address/faces';
import type { CatalogueStar } from '../../universe/ages/gives';
import { cosmologyIn, specIn } from '../../universe/common';
import type { Address } from '../../universe/interface';
import { lawsAt, nowAt, timeLimitWords } from '../../universe/time/now';

export function catalogueAges({ seed, how }: UniverseAsked) {
  const sky = skyAt(seed, how);
  const law = cosmologyIn(how), now = nowAt(how, 0n, law);
  const references = new BoundedMap<string, Promise<Result<StarReference, AnswerFault>>>(64);
  function resolveStar(galaxy: Address, place: StarPlace): Promise<Result<StarReference, AnswerFault>> {
    if (!now.ok) return Promise.resolve(failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) }));
    const name = keyOf(galaxy);
    const address = placeKey({ galaxy: name, star: place });
    const pending = references.getOrMake(address, () => openStar(name, address, now.value).then(answer => {
      if (!answer.ok && references.peek(address) === pending) references.delete(address);
      return answer;
    }));
    return pending;
  }
  async function openStar(name: string, address: string, epoch: Extract<typeof now, { ok: true }>['value']): Promise<Result<StarReference, AnswerFault>> {
    const found = await readStar({ seed, how, address, moment: 0n });
    if (!found.ok) return found;
    const { unitPc, star } = found.value;
    const row = catalogueStar(name, unitPc, star);
    const spec = specIn({ ...specOf(star), mass: row.massSun }, lawsAt(how, epoch, law));
    let life: ReturnType<typeof lifeOfSystem> | undefined;
    return succeeded({ spec, async catalogueAt(moment: bigint): Promise<Answer<CatalogueStar>> {
      if (moment === 0n) return succeeded(row);
      life ??= lifeOfSystem(spec);
      const primary = stars(life.today)[0]!;
      const track = life.trackAt(primary, moment);
      if (track.ageGyr === spec.age) return succeeded(row);
      const { progenitorMassSun: _before, ...identity } = row;
      return succeeded({
        ...identity, ageGyr: track.ageGyr, massSun: track.massSuns, lightLsunR: track.redLightSuns,
        ...track.kind === 'what-is-left' && { progenitorMassSun: track.initialMassSuns },
      });
    } });
  }
  return agesFace(sky, how, resolveStar);
}
