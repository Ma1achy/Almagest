import { layRings, ringPlan } from './work';

export const ringJobs = { id: ringPlan.id, jobs: { rings: { ...ringPlan.jobs.rings, run: layRings } } };
