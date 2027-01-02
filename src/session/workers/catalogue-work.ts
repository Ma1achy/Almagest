import type { CellAsk, NearAsk, PointAsk, RootAsk, TreeAsk } from './catalogue-plan';
import { universeFrame } from '../../core/physics/frames/coordinates';
import { broken, failed, succeeded, type Result } from '../../core/result';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { catalogueOf } from '../../universe/catalogue/shared';
import type { JobSource } from '../../engine/run/jobs/queue';
import type { Address, PickFault } from '../../universe/interface';
import { galaxyIn } from '../galaxy/frame';
import { stateAt } from '../../universe/ages/face';
import { lifeOfSystem } from '../../universe/ages/system';
import { read } from '../../universe/time/clock';
import { catalogueJobs, type AgeAsk, type AgesAsk, type CatalogueAsk, type GalaxyAnswer, type GalaxyAsk, type PastAsk, type PopulationAsk, type StartAsk, type PickAnswerFault } from './catalogue-plan';

function* pickSteps({ seed, causes, wish, centre }: StartAsk): Generator<void, Result<Address, PickAnswerFault>> {
  const sky = catalogueOf(seed, causes);
  let nearest: Address | undefined;
  for (const batch of sky.searchGalaxies({ wish, most: 1, skipFarther: true, budget: Infinity }, centre)) {
    if (batch && !batch.ok) return failed(batch.error);
    if (batch?.value.matches.length) nearest = batch.value.matches[0]!.address;
    yield;
  }
  return nearest ? succeeded(nearest) : failed({ kind: 'no match', wish, message: 'Nothing like that within reach' } satisfies PickFault);
}

function agesOf({ seed, causes, how, address }: Omit<AgeAsk, 'ticks'>) {
  const place = { sky: catalogueOf(seed, causes), address, how };
  return (ticks: string) => {
    const moment = read(ticks);
    return moment.ok ? stateAt(place, moment.value) : broken(moment.error.message);
  };
}

function* agesSteps(ask: AgesAsk): Generator<void, ReturnType<ReturnType<typeof agesOf>>[]> {
  const ages: ReturnType<ReturnType<typeof agesOf>>[] = [], at = agesOf(ask);
  for (const ticks of ask.ticks) {
    ages.push(at(ticks));
    yield;
  }
  return ages;
}

export const catalogueWork = { ...catalogueJobs, jobs: {
  pick: { ...catalogueJobs.jobs.pick, steps: pickSteps, run: (ask: StartAsk) => atOnce(pickSteps(ask)) },
  record: { ...catalogueJobs.jobs.record, run: ({ seed, causes, how, address, now, observer }: GalaxyAsk): GalaxyAnswer => {
    const sky = catalogueOf(seed, causes), found = galaxyIn(sky, universeFrame(), address, now, observer, how), hosts = found.ok && sky.hostsOf(address);
    return hosts && hosts.ok && found.ok ? succeeded({ ...found.value, hosts: structuredClone(hosts.value) }) : found;
  } },
  age: { ...catalogueJobs.jobs.age, run: (ask: AgeAsk) => agesOf(ask)(ask.ticks) },
  ages: { ...catalogueJobs.jobs.ages, steps: agesSteps, run: (ask: AgesAsk) => atOnce(agesSteps(ask)) },
  stellarRoot: { ...catalogueJobs.jobs.stellarRoot, run: async (ask: RootAsk) => atOnce((await import('./stellar-work')).stellarRootSteps(ask)),
    async *steps(ask: RootAsk) { return yield* (await import('./stellar-work')).stellarRootSteps(ask); } },
  starsNear: { ...catalogueJobs.jobs.starsNear, run: async (ask: NearAsk) => atOnce((await import('./stellar-work')).starsNearSteps(ask)),
    async *steps(ask: NearAsk) { return yield* (await import('./stellar-work')).starsNearSteps(ask); } },
  star: { ...catalogueJobs.jobs.star, run: async ({ question, draw, root, record }: PointAsk) =>
    (await import('../../search/distance/addressed')).starAtAddress(question, draw, { root, record }) },
  cellStar: { ...catalogueJobs.jobs.cellStar, run: async ({ question, record }: CellAsk) => (await import('../../search/distance/addressed')).starOfCellAt(question, record) },
  stellarDraw: { ...catalogueJobs.jobs.stellarDraw, run: async (ask: TreeAsk) => atOnce((await import('./stellar-work')).preparedDrawSteps(ask)),
    async *steps(ask: TreeAsk) { return yield* (await import('./stellar-work')).preparedDrawSteps(ask); } },
  past: { ...catalogueJobs.jobs.past, run: ({ spec }: PastAsk) => lifeOfSystem(spec).past },
  savedHosts: { ...catalogueJobs.jobs.savedHosts, run: ({ seed, causes }: CatalogueAsk) => catalogueOf(seed, causes).save() },
  population: { ...catalogueJobs.jobs.population, run: ({ seed, causes, now }: PopulationAsk) =>
    succeeded(catalogueOf(seed, causes).standPopulation(now)) },
} } satisfies JobSource;
