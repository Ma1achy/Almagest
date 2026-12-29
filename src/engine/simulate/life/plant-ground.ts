import { grows } from '../../../makers/land/planet-sites/site-place';
import type { Land } from '../../../makers/land/planet-sites/land/ground/relief';
import { landPlantEra } from '../../../makers/life/flora/sites/era';

export function plantGround(land: Land | undefined): boolean {
  return grows(land) && (!land?.planet || landPlantEra(land.planet));
}

export function beforeLandPlants(land: Land | undefined): boolean {
  return !!land?.planet && !land.place && !landPlantEra(land.planet);
}
