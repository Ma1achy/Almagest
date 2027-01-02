import { heldRegion } from '../../../../../makers/land/terrain/landforms/water/place';
import { heldPlaces } from '../../../../../makers/land/terrain/patterns/place';
import { reliefSteps } from './relief';
import { coarseLand, firstGround, solve } from './first';
import { world } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { airSteps, charterSteps, type Charter } from '../../../../../makers/land/planet-sites/living/globe';
import { sitePatchSteps } from './site';
import { siteGridOnly } from '../../../../../makers/land/planet-sites/site-place';
import { profileMs } from '../../../../../core/tape/profile';
import '../../../../../makers/life/alien/ossar/code';
import { sampleGasPatch, samplePatchSteps, type Patch } from '../ground/patch';
import { makePageSteps, type Page } from './index';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { heldWorlds, worldFor } from '../../../../../engine/run/fields/near';
import { ledger } from '../../../../../core/memory/ledger';
import { ownerBytes } from '../../../../../engine/run/memory/owner-bytes';
import { heldGlobes } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import { planetPlan, type LifeAsk } from '../../requests';

export interface PageJob { relief?: true; chip?: ArrayBuffer; coarse?: true; district?: import('./district').District; preview?: Charter; land: Land; radiusM: number; face: number; level: number; i: number; j: number; side?: number; depthBar?: number }
export interface MadePage { page: Page | Patch; ms: number }

export function* pageSteps(job: PageJob): Generator<void, MadePage> {
  if (job.side && job.land.planet?.giant) {
    const t = profileMs();
    return { page: sampleGasPatch(job.land.planet, job.radiusM, job, job.side, job.depthBar), ms: profileMs() - t };
  }
  const land = job.coarse && coarseLand(job.land) || job.land;
  const w = job.preview ? world(land, job.radiusM, job.preview) : worldFor(land, job.radiusM);
  function* make(): Generator<void, Page | Patch> {
    if (!job.side) return yield* makePageSteps(w, job.face, job.level, job.i, job.j);
    const patch = yield* (siteGridOnly(w) ? sitePatchSteps : samplePatchSteps)(w, job, job.side);
    return job.relief ? yield* reliefSteps(w, job, job.side, patch) : patch;
  }
  yield;
  const run = make();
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

const { page, patch, relief, deep, held } = planetPlan.jobs;
function* climateSteps({ planet, radiusM, told }: LifeAsk) {
  return yield* airSteps(planet, radiusM, told ?? (yield* charterSteps(planet, radiusM)));
}

export const groundJobs = {
  form: { ...planetPlan.jobs.form, run: firstGround },
  solve: { ...planetPlan.jobs.solve, run: solve },
  charter: { ...planetPlan.jobs.charter, steps: ({ planet, radiusM }: LifeAsk) => charterSteps(planet, radiusM), run: ({ planet, radiusM }: LifeAsk) => atOnce(charterSteps(planet, radiusM)) },
  climate: { ...planetPlan.jobs.climate, steps: climateSteps, run: (ask: LifeAsk) => atOnce(climateSteps(ask)) },
  preview: { ...planetPlan.jobs.preview, run: pageOf, steps: pageSteps },
  page: { ...page, run: pageOf, steps: pageSteps },
  patch: { ...patch, run: pageOf, steps: pageSteps },
  relief: { ...relief, run: pageOf },
  deep: { ...deep, run: pageOf, steps: pageSteps },
  held: { ...held, run: () => ({ ...ownerBytes({ sites: heldPlaces(), region: heldRegion(), maps: heldGlobes(), worlds: heldWorlds() }), ...ledger.byOwner() }) },
};
export const loadClimateJobs = () => import('../../living/air/climate-work').then(m => m.climateJobs);
