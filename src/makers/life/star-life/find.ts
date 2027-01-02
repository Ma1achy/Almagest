import { nextTurn } from '../../../core/workers/turn';
import { succeeded } from '../../../core/result';
import type { FindMatch, FindReading, FindRequest, MissingFact } from '../../../universe/address/find';
import type { Answer } from '../../../universe/address/faces';
import { stars as starsOf } from '../../../universe/systems/record';

export async function findBlooms(ask: FindRequest): Promise<Answer<FindReading>> {
  const life = await ask.take('star-life');
  if (!life.ok) return life;
  const candidates = await ask.stars();
  if (!candidates.ok) return candidates;
  const matches: FindMatch[] = [], unavailable: MissingFact[] = [];
  let examined = 0;
  for (const candidate of candidates.value.slice(0, ask.budget)) {
    await nextTurn();
    examined++;
    const { address, atPc } = candidate;
    const place = { address, moment: ask.moment };
    const bloom = await life.value.of(place);
    if (!bloom.ok) {
      if (bloom.error.kind !== 'nothing-there') unavailable.push({ address, stage: 'star-life', fault: bloom.error });
      continue;
    }
    const { stage, coverMean: cover } = bloom.value;
    if (stage !== 'bloom') continue;
    const age = await ask.at('ages', place);
    if (!age.ok) { unavailable.push({ address, stage: 'ages', fault: age.error }); continue; }
    const primary = age.value.system && starsOf(age.value.system.system)[0];
    if (!primary) {
      unavailable.push({ address, stage: 'framing', fault: { kind: 'part-not-in-yet', what: 'stellar radius at this date' } });
      continue;
    }
    matches.push({ address, atPc, radiusM: primary.radius, stage, cover, why: `Bloom covers ${(100 * cover).toPrecision(3)}% of the star.` });
  }
  return succeeded({ matches, examined, truncated: candidates.value.length > ask.budget, unavailable });
}
