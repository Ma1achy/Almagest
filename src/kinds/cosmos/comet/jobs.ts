import type { TailAsk } from '../../../makers/cosmos/small-bodies/tails/axes';
import { dustSteps } from '../../../makers/cosmos/small-bodies/tails/dust';
import { atOnce } from '../../../makers/cosmos/galaxy/slices';
import { tailPlan } from './work';

export const tailJobs = { id: tailPlan.id, jobs: { dust: { ...tailPlan.jobs.dust, run: (ask: TailAsk) => atOnce(dustSteps(ask)), steps: dustSteps } } };
