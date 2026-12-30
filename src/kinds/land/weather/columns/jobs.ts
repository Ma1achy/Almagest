import { BoundedMap } from '../../../../core/memory/cache';
import { failed } from '../../../../core/result';
import { profileMs } from '../../../../core/tape/profile';
import { atPlace } from '../../../../engine/run/fields/addressed';
import type { Clouds } from '../../../../engine/render/volume/clouds/gives';
import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import { read } from '../../../../universe/time/clock';
import { fillVolume, type Fill, type Filled } from './fill';

export interface BrickRequest extends UniverseAsked {
  address: string;
  ticks: string;
  revision: number;
  box: Fill;
}

export interface MadeBrick { result: Filled; fillMs: number }

const opened = new BoundedMap<string, Promise<Answer<Clouds>>>(8);

async function skyFor({ address, seed, how, ticks }: BrickRequest): Promise<Answer<Clouds>> {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'cloud clock', says: moment.error.message });
  const { facesFor } = await import('../../../../session/plug/faces');
  const { plugs } = await import('../../../../session/plug/cards');
  const { default: plug } = await import('../plug');
  const take = facesFor(plugs, { seed, how })(plug);
  return atPlace(take, 'clouds', { address, moment: moment.value });
}

async function fill(request: BrickRequest): Promise<MadeBrick> {
  const { box, ...place } = request;
  const key = JSON.stringify(place);
  const sky = await opened.getOrMake(key, () => skyFor(request));
  if (!sky.ok) opened.delete(key);
  const start = profileMs();
  const result = sky.ok ? fillVolume(sky.value, box) : sky;
  return { result, fillMs: profileMs() - start };
}

export const cloudJobs = { id: 'cloud-volumes', jobs: { brick: { estimateMs: 20, run: fill } } };
