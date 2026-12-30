import { BoundedMap } from '../../../../core/memory/cache';
import { failed } from '../../../../core/result';
import { profileMs } from '../../../../core/tape/profile';
import { atPlace } from '../../../../engine/run/fields/addressed';
import type { Clouds } from '../../../../engine/render/volume/clouds/gives';
import type { Answer, Take, UniverseAsked } from '../../../../universe/address/faces';
import { read } from '../../../../universe/time/clock';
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

async function skyFor({ address, seed, how, ticks }: BrickRequest, takeFor?: TakeFor): Promise<Answer<Clouds>> {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'cloud clock', says: moment.error.message });
  if (!takeFor) return failed({ kind: 'not-loaded', face: 'clouds', why: 'cloud job opened without faces' });
  const take = takeFor({ seed, how });
  return atPlace(take, 'clouds', { address, moment: moment.value });
}

async function fill(request: BrickRequest, takeFor?: TakeFor): Promise<MadeBrick> {
  const { box, ...place } = request;
  const key = JSON.stringify(place);
  const sky = await opened.getOrMake(key, () => skyFor(request, takeFor));
  if (!sky.ok) opened.delete(key);
  const start = profileMs();
  const result = sky.ok ? fillVolume(sky.value, box) : sky;
  return { result, fillMs: profileMs() - start };
}

export const cloudJobs = { id: 'cloud-volumes', jobs: { brick: { estimateMs: 20, run: (request: BrickRequest) => fill(request) } } };

export const openCloudJobs = (takeFor: TakeFor) => ({
  id: cloudJobs.id,
  jobs: { brick: { estimateMs: 20, run: (request: BrickRequest) => fill(request, takeFor) } },
});
