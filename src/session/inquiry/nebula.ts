import { attemptAsync, failed } from '../../core/result';
import { interstellarJobs, type NebulaLocationResult } from '../../engine/render/volume/scene/jobs';
import type { Jobs } from '../../engine/run/jobs/queue';
import { existingWork } from '../../engine/run/jobs/index';
import type { NebulaPlace } from '../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, AnswerFault, UniverseAsked } from '../../universe/address/faces';
import { written, type Moment } from '../../universe/time/clock';

export interface NebulaAsk { readonly address: string; readonly galaxy: string; readonly moment: Moment }

export async function nebulaAt(universe: UniverseAsked | undefined, { address, galaxy, moment }: NebulaAsk, jobs: Pick<Jobs, 'request'> | undefined = existingWork()): Promise<Answer<NebulaPlace>> {
  if (!universe || !jobs) return failed({ kind: 'part-not-in-yet', what: 'nebulae of ' + galaxy });
  const { seed, how } = universe;
  const made = await attemptAsync(() => jobs.request<NebulaLocationResult>(interstellarJobs, 'nebula-location', { seed, how, address: galaxy, nebulaAddress: address, ticks: written(moment), revision: 0 }, 'standing'),
    (why): AnswerFault => ({ kind: 'not-loaded', face: 'nebula location', why: String(why) }));
  return made.ok ? made.value.result : made;
}
