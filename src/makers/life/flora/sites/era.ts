import { lifeStageAt } from '../../biospheres/habitat/world';
import { wet, type Planet, type PlanetSort } from '../../../land/planet-sites/living/record';

export function landPlantEra(planet: PlanetSort & Partial<Pick<Planet, 'seed'>>): boolean {
  const worldSeed = planet.past?.world ?? planet.seed;
  if (worldSeed === undefined) return false;
  const { stage } = lifeStageAt({
    worldSeed,
    ageGyr: planet.age,
    oxygenShare: planet.gases.o2 ?? 0,
    liquidSea: wet(planet),
    imagined: 0,
    pressurePa: planet.pressure,
    meanWarmthK: planet.warmth,
  }, planet.age);
  return stage === 'forest' || stage === 'complex';
}
