import type { JobSource } from '../../../../run/jobs/queue';
import { spacePixels } from './pixels';
import { spaceMapPlan, type SpaceBandAsk, type SpaceBandMade } from './work';

export const spaceMapJobs = {
  id: spaceMapPlan.id,
  jobs: {
    band: {
      ...spaceMapPlan.jobs.band,
      run: ({ view, ways }: SpaceBandAsk): SpaceBandMade => ({ rays: spacePixels(view, ways) }),
    },
  },
} satisfies JobSource;
