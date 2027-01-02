import { atTheEnd } from '../../../core/workers/steps';
import type { WorldOf } from '../../../engine/run/jobs/queue';
import { rainPlan, type MadeRain } from '../../../kinds/land/weather/sky/rain';
import type { TakeFor } from '../../plug/contract';
import { rainTableSteps } from './face';

export const rainJobs = (takeFor: TakeFor) => {
  const steps = ({ universe, address, ticks }: WorldOf) => rainTableSteps(takeFor(universe), { address, moment: BigInt(ticks) });
  return { ...rainPlan, jobs: { rain: { ...rainPlan.jobs.rain, steps, run: (asked: WorldOf): Promise<MadeRain> => atTheEnd(steps(asked)) } } };
};
