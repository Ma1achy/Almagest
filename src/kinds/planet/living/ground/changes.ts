import { sampleClimateMonth } from '../../../../makers/land/climate';
import type { GroundCauses } from '../../../../makers/land/minerals/world-profile';
import { smooth } from '../../../../makers/land/noise';
import { broadGroundM, mountainsAt } from './broad';
import { finerClimate, type Globe } from '../../../../engine/worlds/living/globe';
import type { Planet } from '../../../../engine/worlds/living/record';

export function groundCauses(planet: Planet, globe: Globe, dir: readonly [number, number, number]): GroundCauses {
  const heightM = broadGroundM(planet, globe, [...dir]), year = sampleClimateMonth(globe.seasonal, dir, heightM, 0, finerClimate(globe, [...dir]));
  return { land: smooth(-60, 60, heightM), low: smooth(1500, 200, heightM), range: mountainsAt(planet, globe, [...dir]), dry: smooth(1.5, 4, year.dryness), ice: year.glacierIce };
}
