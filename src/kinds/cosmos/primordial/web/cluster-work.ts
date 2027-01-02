import { catalogueOf } from '../../../../universe/catalogue/shared';
import { succeeded } from '../../../../core/result';
import type { JobSource } from '../../../../engine/run/jobs/queue';
import { loadDeepFieldBackground } from '../background/deep-field';
import { catalogueCauses } from '../../../../universe/catalogue/causes';
import { clusterJobs, type ClusterRegion } from './clusters';
import { halosInSteps, type ClusterHalo } from './map';

function* regionSteps({ seed, how, cornerMpc, wideMpc, redshift }: ClusterRegion) {
  const causes = catalogueCauses(how);
  const sky = catalogueOf(seed, causes);
  const found = yield* halosInSteps(sky, cornerMpc, wideMpc, redshift, causes);
  if (!found.ok) return found;
  return succeeded(found.value.slice(0, 32).map((halo): ClusterHalo => ({
    ...halo,
    nowMpc: [cornerMpc[0] + halo.nowMpc[0], cornerMpc[1] + halo.nowMpc[1], cornerMpc[2] + halo.nowMpc[2]],
  })));
}

function regionOf(region: ClusterRegion) {
  for (const work = regionSteps(region);;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

export const clusterWork = { ...clusterJobs, jobs: {
  region: { ...clusterJobs.jobs.region, run: regionOf, steps: regionSteps },
  mean: { ...clusterJobs.jobs.mean, run: (seed: number) => loadDeepFieldBackground(catalogueOf(seed)) },
} } satisfies JobSource;
