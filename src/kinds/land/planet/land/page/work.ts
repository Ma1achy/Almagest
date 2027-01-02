import { rehearseGround } from '../../../../../makers/land/planet-sites/living/globe';
import { SIDE } from '../ground/under';
import { withSheet } from './samples';
import { showsDistricts } from './districted';
import { heldRegion } from '../../../../../makers/land/terrain/landforms/water/place';
import { heldPlaces } from '../../../../../makers/land/terrain/patterns/place';
import { reliefSteps } from './relief';
import { coarseLand, firstGround, solve } from './first';
import { world } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { charterSteps, groundClimateSteps, type Charter } from '../../../../../makers/land/planet-sites/living/globe';
import { sitePatchSteps } from './site';
import { siteGridOnly } from '../../../../../makers/land/planet-sites/site-place';
import { profileMs } from '../../../../../core/tape/profile';
import { sampleGasPatch, samplePatchSteps, type Patch } from '../ground/patch';
import { makePageSteps, type Page } from './index';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { heldWorlds, worldFor } from '../../../../../engine/run/fields/near';
import { ledger } from '../../../../../core/memory/ledger';
import { ownerBytes } from '../../../../../engine/run/memory/owner-bytes';
import { heldGlobes } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import { planetPlan, type DryClimateAsk, type FeetAsk, type LifeAsk } from '../../requests';
import { crustSteps } from '../../../../../makers/land/planet-sites/living/crust';
import { historySteps, type HistoryAsk } from '../../../../../makers/land/planet-sites/living/crust-fields';
import { climateOver, climateOverSteps } from '../../../../../makers/land/planet-sites/living/dry-climate';

export interface PageJob { relief?: true; chip?: ArrayBuffer; coarse?: true; plain?: true; district?: import('./district').District; preview?: Charter; land: Land; radiusM: number; face: number; level: number; i: number; j: number; side?: number; depthBar?: number }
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
    const made = yield* (siteGridOnly(w) ? sitePatchSteps : samplePatchSteps)(w, job, job.side), patch = job.plain ? { ...made, stage: 'plain' as const } : made;
    const whole = job.relief ? yield* reliefSteps(w, job, job.side, patch) : patch;
    yield;
    return withSheet(job.land, job.radiusM, job, whole);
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

function feetOf({ land, radiusM, names, preview, plain }: FeetAsk): Patch[] {
  return names.map(name => pageOf({ land, radiusM, face: name.face, level: name.level, i: name.i, j: name.j, side: SIDE, ...preview && { preview },
    ...plain && !preview && showsDistricts(radiusM, name.level) && { plain } }).page as Patch);
}

const { page, patch, relief, deep, held } = planetPlan.jobs;
function* climateSteps({ planet, radiusM, told }: LifeAsk) {
  return yield* groundClimateSteps(planet, radiusM, told ?? (yield* charterSteps(planet, radiusM)));
}

export const groundJobs = {
  rehearse: { ...planetPlan.jobs.rehearse, steps: rehearseGround, run: () => atOnce(rehearseGround()) },
  form: { ...planetPlan.jobs.form, run: firstGround },
  solve: { ...planetPlan.jobs.solve, run: solve },
  charter: { ...planetPlan.jobs.charter, steps: ({ planet, radiusM }: LifeAsk) => charterSteps(planet, radiusM), run: ({ planet, radiusM }: LifeAsk) => atOnce(charterSteps(planet, radiusM)) },
  crust: { ...planetPlan.jobs.crust, steps: ({ planet, radiusM }: LifeAsk) => crustSteps(planet, radiusM),
    run: ({ planet, radiusM }: LifeAsk) => atOnce(crustSteps(planet, radiusM)) },
  'plate-history': { ...planetPlan.jobs['plate-history'], steps: historySteps, run: (ask: HistoryAsk) => atOnce(historySteps(ask)) },
  'dry-climate': { ...planetPlan.jobs['dry-climate'], run: ({ land, radiusM, planet }: DryClimateAsk) => climateOver(worldFor(land, radiusM), planet),
    steps: ({ land, radiusM, planet }: DryClimateAsk) => climateOverSteps(worldFor(land, radiusM), planet) },
  climate: { ...planetPlan.jobs.climate, steps: climateSteps, run: (ask: LifeAsk) => atOnce(climateSteps(ask)) },
  preview: { ...planetPlan.jobs.preview, run: pageOf, steps: pageSteps },
  feet: { ...planetPlan.jobs.feet, run: feetOf },
  page: { ...page, run: pageOf, steps: pageSteps },
  patch: { ...patch, run: pageOf, steps: pageSteps },
  relief: { ...relief, run: pageOf },
  deep: { ...deep, run: pageOf, steps: pageSteps },
  held: { ...held, run: () => ({ ...ownerBytes({ sites: heldPlaces(), region: heldRegion(), maps: heldGlobes(), worlds: heldWorlds() }), ...ledger.byOwner() }) },
};
export const loadClimateJobs = () => import('../../living/air/climate-work').then(m => m.climateJobs);
