import { succeeded, type Result } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { explainWeather } from '../../../makers/land/weather';
import { worldAsked } from '../../../search/place-asked';
import type { VerbAsk, VerbFault } from '../../plug/contract';

// source: OURS, a place on foot, finer than the cells of the weather
const PLACE_M = 1000;

export async function weatherAsked(ask: VerbAsk): Promise<Result<object, VerbFault>> {
  const world = worldAsked(ask);
  if (!world.ok) return world;
  const { body, address, direction } = world.value;
  const weather = await atPlace(ask.take, 'weather', { address, moment: ask.moment });
  if (!weather.ok) return weather;
  const now = weather.value.at({ direction, cellM: PLACE_M, heightM: Number(ask.flags.height ?? 10) });
  return now.ok ? succeeded({ body: body.id, ...explainWeather(now.value, ask.moment) }) : now;
}
