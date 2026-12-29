import { failed, succeeded } from '../../core/result';
import type { Globe } from '../../makers/land/planet-sites/living/globe';
import { globeOf } from '../../makers/land/planet-sites/living/ground/relief';
import type { Planet } from '../../makers/land/planet-sites/living/record';
import { geologySoon } from '../../makers/land/terrain/geology';
import type { Answer } from '../../universe/address/faces';

export async function globeSoon(planet: Planet, radiusM: number): Promise<Answer<Globe>> {
  const ready = planet.tectonics ? await geologySoon() : succeeded(undefined);
  return ready.ok ? succeeded(globeOf(planet, radiusM)) : failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
}
