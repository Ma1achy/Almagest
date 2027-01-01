import { dearSteps } from '../../../../../core/tape/dear';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import { planetPlan, type LifeAsk } from '../../requests';
import { globeSteps } from '../../../../../makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../../../../makers/land/planet-sites/living/globe';
import { weatherMap } from './weather';
import { shoreOf } from '../../land/page/shore';
import { seaCore } from '../../../../../makers/land/sea/core';

function* climate({ planet, radiusM, told }: LifeAsk) {
  const globe = yield* dearSteps('globe', keyOf(planet, radiusM), globeSteps(planet, radiusM, told));
  yield;
  return { globe, weather: weatherMap(planet, globe) };
}

await seaCore.soon();

export const climateJobs = {
  shore: { ...planetPlan.jobs.shore, run: shoreOf },
  globe: { ...planetPlan.jobs.globe, steps: climate, run: (job: LifeAsk) => atOnce(climate(job)) },
  weather: { ...planetPlan.jobs.weather, run: ({ planet, radiusM }: LifeAsk) => ({ weather: weatherMap(planet, globeOf(planet, radiusM)) }) },
};
