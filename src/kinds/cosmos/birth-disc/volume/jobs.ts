import type { Dust } from './dust';
import { gridSteps, lightSteps, wholeOf, type LightAsk } from './grid';
import { discPlan } from './work';

export const discJobs = { id: discPlan.id, jobs: {
  grid: { ...discPlan.jobs.grid, run: (birth: Dust) => wholeOf(gridSteps(birth)), steps: gridSteps },
  light: { ...discPlan.jobs.light, run: (ask: LightAsk) => wholeOf(lightSteps(ask)), steps: (ask: LightAsk) => lightSteps(ask) },
} };
