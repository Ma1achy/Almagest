/** Makes pages of ground. Each job says all that its page depends on. */
import '../../../../makers/alien/ossar/code';
import { sampleGasPatch, samplePatch } from '../ground/patch';
import { makePage } from './index';
import type { Land } from '../ground/relief';
import { heldWorlds, worldFor } from '../../../../engine/fields/near';
import { ownerBytes } from '../../../../engine/memory/owner-bytes';
import { heldGlobes } from '../../living/ground/relief';
import { planetPlan } from '../../requests';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number; side?: number; depthBar?: number }
export function pageOf(job: PageJob) {
  if (job.side && job.land.planet?.giant) {
    const t = performance.now();
    return { page: sampleGasPatch(job.land.planet, job.radiusM, job, job.side, job.depthBar), ms: performance.now() - t };
  }
  const w = worldFor(job.land, job.radiusM);
  const t = performance.now();
  const page = job.side ? samplePatch(w, job, job.side) : makePage(w, job.face, job.level, job.i, job.j);
  return { page, ms: performance.now() - t };
}

const { page, patch, deep, held } = planetPlan.jobs;
/** The part of the planet's jobs that makes ground alone. */
export const groundJobs = {
  page: { ...page, run: pageOf },
  patch: { ...patch, run: pageOf },
  deep: { ...deep, run: pageOf },
  held: { ...held, run: () => ownerBytes({ maps: heldGlobes(), worlds: heldWorlds() }) },
};
export const loadClimateJobs = () => import('../../living/air/climate-work').then(m => m.climateJobs);
