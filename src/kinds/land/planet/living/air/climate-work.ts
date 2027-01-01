import { dearSteps } from '../../../../../core/tape/dear';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import { planetPlan, type LifeAsk } from '../../requests';
import { globeSteps, keyOf } from '../../../../../makers/land/planet-sites/living/globe';
import { shoreOf } from '../../land/page/shore';
import { seaCore } from '../../../../../makers/land/sea/core';

function* climate({ planet, radiusM, told }: LifeAsk) {
  return { globe: yield* dearSteps('globe', keyOf(planet, radiusM), globeSteps(planet, radiusM, told)) };
}

await seaCore.soon();

export const climateJobs = {
  shore: { ...planetPlan.jobs.shore, run: shoreOf },
  globe: { ...planetPlan.jobs.globe, steps: climate, run: (job: LifeAsk) => atOnce(climate(job)) },
};
