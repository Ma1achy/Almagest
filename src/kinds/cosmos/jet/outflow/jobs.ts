import { flowPlan, layFlow } from './work';

export const flowJobs = { id: flowPlan.id, jobs: { bricks: { ...flowPlan.jobs.bricks, run: layFlow } } };
