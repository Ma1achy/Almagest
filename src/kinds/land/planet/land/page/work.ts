import { cragPatch, cragSite } from './crag';
import { profileMs } from '../../../../../core/tape/profile';
import '../../../../../makers/life/alien/ossar/code';
import { sampleGasPatch, samplePatchSteps, type Patch } from '../ground/patch';
import { makePageSteps, type Page } from './index';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { heldWorlds, worldFor } from '../../../../../engine/run/fields/near';
import { ownerBytes } from '../../../../../engine/run/memory/owner-bytes';
import { heldGlobes } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { planetPlan } from '../../requests';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number; side?: number; depthBar?: number }
export interface MadePage { page: Page | Patch; ms: number }

export function* pageSteps(job: PageJob): Generator<void, MadePage> {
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
  yield;
  const run: Generator<void, Page | Patch> = job.side
    ? samplePatchSteps(w, job, job.side)
    : makePageSteps(w, job.face, job.level, job.i, job.j);
  let ms = 0;
  let started = profileMs();
  let next = run.next();
  ms += profileMs() - started;
  while (!next.done) {
    yield;
    started = profileMs();
    next = run.next();
    ms += profileMs() - started;
  }
  return { page: next.value, ms };
}

export function pageOf(job: PageJob): MadePage {
  const run = pageSteps(job);
  let next = run.next();
  while (!next.done) next = run.next();
  return next.value;
}

const { page, patch, deep, held } = planetPlan.jobs;
export const groundJobs = {
  page: { ...page, run: pageOf, steps: pageSteps },
  patch: { ...patch, run: pageOf, steps: pageSteps },
  deep: { ...deep, run: pageOf, steps: pageSteps },
  held: { ...held, run: () => ownerBytes({ maps: heldGlobes(), worlds: heldWorlds() }) },
};
export const loadClimateJobs = () => import('../../living/air/climate-work').then(m => m.climateJobs);
