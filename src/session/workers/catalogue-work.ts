import type { CellAsk, PointAsk, RootAsk, TreeAsk } from './catalogue-plan';
import { universeFrame } from '../../core/physics/frames/coordinates';
import { broken, failed, succeeded, type Result } from '../../core/result';
import { webCatalogue } from '../../engine/simulate/web/work';
import type { JobSource } from '../../engine/run/jobs/queue';
import type { Address, PickFault } from '../../universe/interface';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { galaxyIn } from '../galaxy/frame';
import { stateAt } from '../../universe/ages/face';
import { read } from '../../universe/time/clock';
import { catalogueJobs, type AgeAsk, type AgesAsk, type CatalogueAsk, type GalaxyAnswer, type GalaxyAsk, type PopulationAsk, type StartAsk, type PickAnswerFault } from './catalogue-plan';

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

function agesOf({ seed, causes, how, address }: Omit<AgeAsk, 'ticks'>) {
  const place = { sky: webCatalogue(seed, causes), address, how };
  return (ticks: string) => {
    const moment = read(ticks);
    return moment.ok ? stateAt(place, moment.value) : broken(moment.error.message);
  };
}

export const catalogueWork = { ...catalogueJobs, jobs: {
  pick: { ...catalogueJobs.jobs.pick, steps: pickSteps, run: pick },
  record: { ...catalogueJobs.jobs.record, run: ({ seed, causes, how, address, now, observer }: GalaxyAsk): GalaxyAnswer => {
    const sky = webCatalogue(seed, causes), found = galaxyIn(sky, universeFrame(), address, now, observer, how), hosts = found.ok && sky.hostsOf(address);
    return hosts && hosts.ok && found.ok ? succeeded({ ...found.value, hosts: structuredClone(hosts.value) }) : found;
  } },
  age: { ...catalogueJobs.jobs.age, run: (ask: AgeAsk) => agesOf(ask)(ask.ticks) },
  ages: { ...catalogueJobs.jobs.ages, run: (ask: AgesAsk) => ask.ticks.map(agesOf(ask)) },
  stellarRoot: { ...catalogueJobs.jobs.stellarRoot, run: async (ask: RootAsk) => atOnce((await import('./stellar-work')).stellarRootSteps(ask)),
    async *steps(ask: RootAsk) { return yield* (await import('./stellar-work')).stellarRootSteps(ask); } },
  star: { ...catalogueJobs.jobs.star, run: async ({ question, draw, root, record }: PointAsk) =>
    (await import('../../search/distance/addressed')).starAtAddress(question, draw, { root, record }) },
  cellStar: { ...catalogueJobs.jobs.cellStar, run: async ({ question, record }: CellAsk) => (await import('../../search/distance/addressed')).starOfCellAt(question, record) },
  stellarDraw: { ...catalogueJobs.jobs.stellarDraw, run: async (ask: TreeAsk) => atOnce((await import('./stellar-work')).preparedDrawSteps(ask)),
    async *steps(ask: TreeAsk) { return yield* (await import('./stellar-work')).preparedDrawSteps(ask); } },
  savedHosts: { ...catalogueJobs.jobs.savedHosts, run: ({ seed, causes }: CatalogueAsk) => webCatalogue(seed, causes).save() },
  population: { ...catalogueJobs.jobs.population, run: ({ seed, causes, now }: PopulationAsk) =>
    succeeded(webCatalogue(seed, causes).standPopulation(now)) },
} } satisfies JobSource;
