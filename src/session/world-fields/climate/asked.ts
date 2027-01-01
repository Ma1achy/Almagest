import { succeeded, type Result } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { worldAsked } from '../../../search/place-asked';
import type { VerbAsk, VerbFault } from '../../plug/contract';

// source: OURS, a place on foot, finer than the cells of the solved climate
const PLACE_M = 1000;

export async function climateAsked(ask: VerbAsk): Promise<Result<object, VerbFault>> {
  const world = worldAsked(ask);
  if (!world.ok) return world;
  const { body, address, direction } = world.value;
  const climate = await atPlace(ask.take, 'climate', { address, moment: ask.moment });
  if (!climate.ok) return climate;
  const spot = { direction, cellM: PLACE_M }, now = climate.value.at(spot);
  if (!now.ok) return now;
  const groundM = 'groundM' in climate.value ? (climate.value as import('./face').SeasonalClimate).groundM(spot) : undefined;
  return succeeded({ body: body.id, ...groundM?.ok && { heightM: groundM.value }, ...now.value });
}
