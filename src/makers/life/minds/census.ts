import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { MindsSummary } from '../biospheres/minds';
import type { MindRecord } from './record';
import type { SpeciesPopulation } from './yield';

export function populationFromWeb(
  { populations }: MindsSummary,
  records: ReadonlyMap<string, MindRecord>,
): Answer<readonly SpeciesPopulation[]> {
  const census: SpeciesPopulation[] = [];
  for (const { speciesId, count, groupCount } of populations) {
    if (!count) continue;
    const record = records.get(speciesId);
    if (!record) return failed({ kind: 'part-not-in-yet', what: `daily plans for ${speciesId}` });
    census.push({ record, groupCount, capacityTotal: count, slotsPerGroup: Math.ceil(count / groupCount) });
  }
  return succeeded(census);
}
