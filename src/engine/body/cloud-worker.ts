/** Makes the cloud over an old place, away from the page (makers/land/cloud.ts): seconds to minutes. */
import { makeCloud, type CloudAsk } from '../../makers/land/cloud';
import { makeEffect } from '../../makers/ground/effects/grid';

// source: makers/land/cloud.ts, grids covering a site can take minutes
export const cloudJobs = { id: 'site-cloud', jobs: {
  grid: {
    estimateMs: 60000, alone: () => 'deep ground',
    run: (ask: CloudAsk) => ask.site.startsWith('effect ') ? makeEffect(ask.site.slice(7)) : makeCloud(ask),
  },
} };
