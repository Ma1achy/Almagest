import { charterWithClimate } from '../../kinds/land/planet/requests';
import type { Jobs } from '../../engine/run/jobs/queue';
import { succeeded } from '../../core/result';
import type { Answer, UniverseAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';
import { askLand } from '../deep-field/land-jobs';

// source: OURS, where a visit is known to go next needs nothing of the web or of the galaxy: its land, its charter and its climate are made behind all that the first picture waits for, and whoever asks for them later lifts them
export async function goalAhead(jobs: Jobs, universe: UniverseAsked, address: string, moment: Moment): Promise<Answer<'made' | 'no living ground'>> {
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star || !parts.value.body) return succeeded('no living ground');
  const { galaxy, star, body } = parts.value, made = await askLand(jobs, universe, { address: placeKey({ galaxy, star, body }), moment }, 'chosen');
  if (!made.result.ok) return made.result;
  const { recipe } = made.result.value, planet = recipe?.land.planet;
  if (!recipe || !planet || planet.giant) return succeeded('no living ground');
  await charterWithClimate(jobs, planet, recipe.radiusM, 'chosen');
  return succeeded('made');
}
