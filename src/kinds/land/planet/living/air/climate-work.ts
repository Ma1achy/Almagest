import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import { planetPlan, type LifeAsk } from '../../requests';
import { globeSteps } from '../../../../../makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { weatherMap } from './weather';

function* climate({ planet, radiusM, told }: LifeAsk) {
  const globe = yield* globeSteps(planet, radiusM, told);
  yield;
  return { globe, weather: weatherMap(planet, globe) };
}

export const climateJobs = {
  globe: { ...planetPlan.jobs.globe, steps: climate, run: (job: LifeAsk) => atOnce(climate(job)) },
  weather: { ...planetPlan.jobs.weather, run: ({ planet, radiusM }: LifeAsk) => ({ weather: weatherMap(planet, globeOf(planet, radiusM)) }) },
};
