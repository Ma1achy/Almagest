import { cragPatch, cragSite } from './crag';
import { profileMs } from '../../../../../core/tape/profile';
import '../../../../../makers/life/alien/ossar/code';
import { sampleGasPatch, samplePatch } from '../ground/patch';
import { makePage } from './index';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { heldWorlds, worldFor } from '../../../../../engine/run/fields/near';
import { ownerBytes } from '../../../../../engine/run/memory/owner-bytes';
import { heldGlobes } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { planetPlan } from '../../requests';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number; side?: number; depthBar?: number }
export function pageOf(job: PageJob) {
  if (job.side && job.land.planet?.giant) {
    const t = profileMs();
    return { page: sampleGasPatch(job.land.planet, job.radiusM, job, job.side, job.depthBar), ms: profileMs() - t };
  }
  const site = cragSite(job.land.made);
  if (site && job.side) {
    const t = profileMs();
    return { page: cragPatch(site, job.radiusM, job, job.side), ms: profileMs() - t };
  }
  const w = worldFor(job.land, job.radiusM);
  const t = profileMs();
  const page = job.side ? samplePatch(w, job, job.side) : makePage(w, job.face, job.level, job.i, job.j);
  return { page, ms: profileMs() - t };
}

const { page, patch, deep, held } = planetPlan.jobs;
export const groundJobs = {
  page: { ...page, run: pageOf },
  patch: { ...patch, run: pageOf },
  deep: { ...deep, run: pageOf },
  held: { ...held, run: () => ownerBytes({ maps: heldGlobes(), worlds: heldWorlds() }) },
};
export const loadClimateJobs = () => import('../../living/air/climate-work').then(m => m.climateJobs);
