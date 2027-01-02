import { failed, succeeded } from '../../core/result';
import { firstWatersWorldOf } from '../../kinds/land/planet/living/sea/waters-of';
import { figureRiseM, levelUp } from '../../makers/land/planet-sites/land/ground/datum-radius';
import { openWaters } from '../../makers/land/waters/face';
import { atPlace } from '../../engine/run/fields/addressed';
import type { Answer, Faces, Take } from '../../universe/address/faces';
import { charterSoon } from '../deep-field/globe';
import { overFigure, watersFault } from './face';

type FirstWaters = Faces['first-waters'] extends { of(...asked: never[]): Promise<Answer<infer Given>> } ? Given : never;

export const firstWatersFrom = (take: Take): Faces['first-waters'] => ({ async of(asked): Promise<Answer<FirstWaters>> {
  const planets = await atPlace(take, 'planet', asked);
  if (!planets.ok) return planets;
  const { system, body } = planets.value, dated = await atPlace(take, 'world-land', asked);
  if (!dated.ok) return dated;
  const surface = dated.value.recipe, planet = surface?.land.planet;
  if (!planet || planet.giant) return failed({ kind: 'nothing-there', address: asked.address, what: 'seas that stand before the climate' });
  const { land, radiusM } = surface, charter = await charterSoon(planet, radiusM, asked.address);
  if (!charter.ok) return charter;
  const opened = openWaters(firstWatersWorldOf({ planet, charter: charter.value, radiusM, system, bodyId: body.id }));
  if (!opened.ok) return failed(watersFault(opened.error));
  const { at, dryAt, holdsNone } = opened.value, figure = land.datum && { riseM: figureRiseM.bind(undefined, land.datum, radiusM), levelUp: levelUp.bind(undefined, { radiusM, land }) };
  return succeeded({ holdsNone, dryAt: ({ direction, cellM }) => dryAt({ dir: direction, footprintM: cellM }, asked.moment),
    at({ direction, cellM, heightM, mean }) {
      const sample = at({ dir: direction, footprintM: cellM, subSurfaceDepthM: heightM === undefined ? 0 : Math.max(0, -heightM), mean }, asked.moment);
      return sample.ok ? succeeded(overFigure(sample.value, direction, figure)) : failed(watersFault(sample.error));
    } });
} });
