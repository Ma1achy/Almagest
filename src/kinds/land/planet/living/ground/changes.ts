import { sampleClimateMonth } from '../../../../../makers/land/terrain-processes/climate';
import type { GroundCauses } from '../../../../../makers/land/terrain-processes/minerals/world-profile';
import { smooth } from '../../../../../makers/land/terrain-processes/noise';
import { broadGroundM, mountainsAt } from './broad';
import { finerClimate, type Globe } from '../../../../../makers/land/planet-sites/living/globe';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';

export function groundCauses(planet: Planet, globe: Globe, dir: readonly [number, number, number]): GroundCauses {
  const heightM = broadGroundM(planet, globe, [...dir]), year = sampleClimateMonth(globe.seasonal, dir, heightM, 0, finerClimate(globe, [...dir]));
  return { land: smooth(-60, 60, heightM), low: smooth(1500, 200, heightM), range: mountainsAt(planet, globe, [...dir]), dry: smooth(1.5, 4, year.dryness), ice: year.glacierIce };
}
