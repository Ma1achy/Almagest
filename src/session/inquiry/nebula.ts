import { attemptAsync, failed, succeeded } from '../../core/result';
import { interstellarJobs, type GalaxyRegionsResult } from '../../engine/render/volume/scene/jobs';
import type { Jobs } from '../../engine/run/jobs/queue';
import { existingWork } from '../../engine/run/jobs/index';
import type { NebulaNear } from '../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, AnswerFault, UniverseAsked } from '../../universe/address/faces';
import { written, type Moment } from '../../universe/time/clock';

export interface NebulaAsk { readonly address: string; readonly galaxy: string; readonly moment: Moment }

export async function nebulaAt(universe: UniverseAsked | undefined, { address, galaxy, moment }: NebulaAsk, jobs: Pick<Jobs, 'request'> | undefined = existingWork()): Promise<Answer<NebulaNear>> {
  if (!universe || !jobs) return failed({ kind: 'part-not-in-yet', what: 'nebulae of ' + galaxy });
  const { seed, how } = universe;
  const made = await attemptAsync(() => jobs.request<GalaxyRegionsResult>(interstellarJobs, 'regions', { seed, how, address: galaxy, ticks: written(moment), revision: 0, leastShare: 0 }, 'standing'),
    (why): AnswerFault => ({ kind: 'not-loaded', face: 'nebulae', why: String(why) }));
  if (!made.ok) return made;
  const { result } = made.value;
  if (!result.ok) return result;
  const found = result.value.find(nebula => nebula.address === address);
  return found ? succeeded(found) : failed({ kind: 'nothing-there', address, what: 'nebula at this date' });
}
