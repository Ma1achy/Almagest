import { succeeded } from '../../../core/result';
import type { Answer, Spot } from '../../../universe/address/faces';
import { PEOPLE_AGE_GYR } from '../../../universe/systems/air/oxygen';
import type { Moment } from '../../../universe/time/clock';
import { momentFromDeltaGyr } from '../../../universe/time/now';
import { isAnimal } from './fields';
import type { ToolUseOrigin } from './gives';
import { homeRealm } from './habitat/niche';
import type { PlaceSpecies, PlaceWeb } from './web';

function learning(animal: PlaceSpecies) {
  const { record, groupSize, eatsGM2Yr, eatenGM2Yr, growsGM2Yr } = animal;
  if (!isAnimal(record) || homeRealm(record) !== 'dry' || !animal.densityPerM2 || eatsGM2Yr <= 0) return;
  if (record.ways.social === 'solitary' || groupSize < 2 || animal.speedMS <= 0) return;
  const grip = record.parts.find(part => part.tags.includes('climbing') || part.tags.includes('digging')
    || (part.tags.includes('grasping') && part.quantities.gapeM?.value));
  if (!grip) return;
  const { generationYr, metabolicW, massKg } = record.body;
  // source: PRIOR, social learning requires a demonstrator and a surviving learner. Predation removes a share of each generation.
  const loss = growsGM2Yr > 0 ? Math.min(1, eatenGM2Yr / growsGM2Yr) : 1;
  const teachers = (groupSize - 1) * (1 - loss);
  if (teachers < 1) return;
  // source: PRIOR, compare the group's metabolic budget with the cost of a human brain, about 20 W (Raichle and Gusnard 2002).
  const brainW = 20;
  const learningW = metabolicW.value * (record.ways.social === 'colony' ? groupSize : 1);
  const learningShare = Math.min(1, learningW / brainW);
  return { grip: grip.name, massKg: massKg.value, learningW, learningShare, social: record.ways.social, groupSize,
    generationYr: generationYr.value, eatsGM2Yr, eatenGM2Yr, teachers };
}

export function toolOrigins(baseAgeGyr: number, observed: Moment, moment: Moment | undefined,
  spots: readonly Spot[], read: (spot: Spot) => Answer<PlaceWeb>): Answer<readonly ToolUseOrigin[]> {
  const origins = new Map<string, ToolUseOrigin>();
  for (const spot of spots) {
    const found = read(spot);
    if (!found.ok) return found;
    if (!found.value.place.dry) continue;
    const { meanWarmthC } = found.value.place.dry;
    for (const animal of found.value.species) {
      const evidence = learning(animal);
      if (!evidence) continue;
      const { id: speciesId, divergedGyr } = animal.record;
      const start = momentFromDeltaGyr(Math.max(PEOPLE_AGE_GYR, divergedGyr) - baseAgeGyr);
      // source: PRIOR, technological traditions over roughly 3 million years of 25-year generations (Lomekwi, Harmand et al. 2015).
      const generations = Math.ceil(3e6 / 25 / (evidence.teachers * evidence.learningShare));
      const since = (start > observed ? start : observed) + momentFromDeltaGyr(generations * evidence.generationYr / 1e9);
      const prior = origins.get(speciesId);
      if ((moment === undefined || since <= moment) && (!prior || prior.since > since)) {
        origins.set(speciesId, { speciesId, since, evidence: { ...evidence, meanWarmthC, divergedGyr, generations, spot, observed } });
      }
    }
  }
  return succeeded([...origins.values()].sort((a, b) => a.speciesId < b.speciesId ? -1 : 1));
}
