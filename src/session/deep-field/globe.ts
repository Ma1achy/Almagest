import { existingWork } from '../../engine/run/jobs';
import { attemptAsync, failed, succeeded } from '../../core/result';
import type { Globe } from '../../makers/land/planet-sites/living/globe';
import { globeOf, held } from '../../makers/land/planet-sites/living/ground/relief';
import type { Planet } from '../../makers/land/planet-sites/living/record';
import { geologySoon } from '../../makers/land/terrain/geology';
import type { Answer } from '../../universe/address/faces';

export async function globeSoon(planet: Planet, radiusM: number, jobs = existingWork()): Promise<Answer<Globe>> {
  const have = held(planet, radiusM);
  if (have) return succeeded(have);
  if (jobs) {
    return attemptAsync(async () => {
      const { climateOf } = await import('../../kinds/land/planet/requests');
      return (await climateOf(jobs, planet, radiusM, 'screen')).globe;
    }, why => ({ kind: 'not-loaded', face: 'climate', why: String(why) } as const));
  }
  const ready = planet.tectonics ? await geologySoon() : succeeded(undefined);
  return ready.ok ? succeeded(globeOf(planet, radiusM)) : failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
}
