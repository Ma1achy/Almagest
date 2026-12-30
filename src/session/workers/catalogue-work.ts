import { universeFrame } from '../../core/physics/frames/coordinates';
import { broken, failed, succeeded, type Result } from '../../core/result';
import { webCatalogue } from '../../engine/simulate/web/work';
import type { JobSource } from '../../engine/run/jobs/queue';
import type { Address, PickFault } from '../../universe/interface';
import { galaxyIn } from '../galaxy/frame';
import { stateAt } from '../../universe/ages/face';
import { read } from '../../universe/time/clock';
import { catalogueJobs, type AgeAsk, type CatalogueAsk, type GalaxyAsk, type PopulationAsk, type StartAsk, type PickAnswerFault } from './catalogue-plan';

function* pickSteps({ seed, causes, wish, centre }: StartAsk): Generator<void, Result<Address, PickAnswerFault>> {
  const sky = webCatalogue(seed, causes);
  let nearest: Address | undefined;
  for (const batch of sky.searchGalaxies({ wish, most: 1, skipFarther: true, budget: Infinity }, centre)) {
    if (batch && !batch.ok) return failed(batch.error);
    if (batch?.value.matches.length) nearest = batch.value.matches[0]!.address;
    yield;
  }
  return nearest ? succeeded(nearest) : failed({ kind: 'no match', wish, message: 'Nothing like that within reach' } satisfies PickFault);
}

function pick(ask: StartAsk) {
  for (const steps = pickSteps(ask);;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export const catalogueWork = { ...catalogueJobs, jobs: {
  pick: { ...catalogueJobs.jobs.pick, steps: pickSteps, run: pick },
  record: { ...catalogueJobs.jobs.record, run: ({ seed, causes, how, address, now, observer }: GalaxyAsk) =>
    galaxyIn(webCatalogue(seed, causes), universeFrame(), address, now, observer, how) },
  age: { ...catalogueJobs.jobs.age, run: ({ seed, causes, how, address, ticks }: AgeAsk) => {
    const moment = read(ticks);
    return moment.ok ? stateAt({ sky: webCatalogue(seed, causes), address, how }, moment.value) : broken(moment.error.message);
  } },
  savedHosts: { ...catalogueJobs.jobs.savedHosts, run: ({ seed, causes }: CatalogueAsk) => webCatalogue(seed, causes).save() },
  population: { ...catalogueJobs.jobs.population, run: ({ seed, causes, now }: PopulationAsk) =>
    succeeded(webCatalogue(seed, causes).standPopulation(now)) },
} } satisfies JobSource;
