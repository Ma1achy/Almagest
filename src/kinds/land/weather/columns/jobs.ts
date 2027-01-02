import { BoundedMap } from '../../../../core/memory/cache';
import { failed } from '../../../../core/result';
import { profileMs } from '../../../../core/tape/profile';
import { atPlace, worldOf } from '../../../../engine/run/fields/addressed';
import type { Clouds } from '../../../../engine/render/volume/clouds/gives';
import type { Answer, Take, UniverseAsked } from '../../../../universe/address/faces';
import { read } from '../../../../universe/time/clock';
import { LAYER, openSkyJobs } from '../sky/jobs';
import { openFallJob } from '../falls/jobs';
import { fillVolume, type Fill, type Filled } from './fill';

type TakeFor = (universe: UniverseAsked) => Take;

export interface BrickRequest extends UniverseAsked {
  address: string;
  ticks: string;
  revision: number;
  box: Fill;
}

export interface MadeBrick { result: Filled; fillMs: number }

const opened = new BoundedMap<string, Promise<Answer<Clouds>>>(8);

type Dated = Pick<BrickRequest, 'address' | 'seed' | 'how' | 'ticks' | 'revision'>;

async function skyFor({ address, seed, how, ticks }: Dated, takeFor?: TakeFor): Promise<Answer<Clouds>> {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'cloud clock', says: moment.error.message });
  if (!takeFor) return failed({ kind: 'not-loaded', face: 'clouds', why: 'cloud job opened without faces' });
  const take = takeFor({ seed, how });
  return atPlace(take, 'clouds', { address, moment: moment.value });
}

async function cloudsFor({ address, seed, how, ticks, revision }: Dated, takeFor?: TakeFor) {
  const place = { address, seed, how, ticks, revision }, key = JSON.stringify(place);
  const sky = await opened.getOrMake(key, () => skyFor(place, takeFor));
  if (!sky.ok) opened.delete(key);
  return sky;
}

async function fill(request: BrickRequest, takeFor?: TakeFor): Promise<MadeBrick> {
  const { box } = request, sky = await cloudsFor(request, takeFor);
  const start = profileMs();
  const result = sky.ok ? fillVolume(sky.value, box) : sky;
  return { result, fillMs: profileMs() - start };
}

// source: seed 1 A2 in Node on an M3, 7 to 13 ms a brick in the middle, and .3 to .7 s with 32 MB for the noise in a hand that has none yet; so one hand lays them all, between the slices of the sky, which wait for them
const brick = { world: worldOf, estimateMs: 20, sector: () => LAYER.sector, alone: () => LAYER.alone };
export const cloudJobs = { id: 'cloud-volumes', jobs: { brick: { ...brick, run: (request: BrickRequest) => fill(request) } } };

export const openCloudJobs = (takeFor: TakeFor) => ({
  id: cloudJobs.id,
  jobs: { brick: { ...brick, run: (request: BrickRequest) => fill(request, takeFor) }, ...openSkyJobs(request => cloudsFor(request, takeFor)), fall: openFallJob(takeFor) },
});
