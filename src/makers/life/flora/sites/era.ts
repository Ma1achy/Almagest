import { lifeStageAt } from '../../biospheres/habitat/world';
import { wet, type Planet } from '../../../land/planet-sites/living/record';

export function landPlantEra(planet: Planet): boolean {
  const { stage } = lifeStageAt({
    worldSeed: planet.past?.world ?? planet.seed,
    ageGyr: planet.age,
    oxygenShare: planet.gases.o2 ?? 0,
    liquidSea: wet(planet),
    imagined: 0,
    pressurePa: planet.pressure,
    meanWarmthK: planet.warmth,
  }, planet.age);
  return stage === 'forest' || stage === 'complex';
}
