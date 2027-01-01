import type { Birth } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { gridSteps, lightSteps, wholeOf, type LightAsk } from './grid';
import { discPlan } from './work';

export const discJobs = { id: discPlan.id, jobs: {
  grid: { ...discPlan.jobs.grid, run: (birth: Birth) => wholeOf(gridSteps(birth)), steps: gridSteps },
  light: { ...discPlan.jobs.light, run: (ask: LightAsk) => wholeOf(lightSteps(ask)), steps: (ask: LightAsk) => lightSteps(ask) },
} };
