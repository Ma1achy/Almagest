import { broken } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { Job, Jobs, Plan } from '../../engine/run/jobs/queue';
import { plugs } from './cards';
import type { Plug } from './contract';
import type { pluggedJobs } from './jobs';

interface HandAsked { readonly hand: number; readonly hands: number }
interface Loaded { readonly systems: readonly string[] }

const firsts = (list: readonly Plug[]) => list.flatMap(({ id, jobs }) => typeof jobs === 'object' && jobs.first ? [{ id, job: jobs.first }] : []);

const plan = {
  // source: the code of the land and of its pages, in Node on a resting machine (1 January 2027)
  estimateMs: 250,
  sector: ({ hand, hands }: HandAsked) => (hand + 0.5) / hands,
};
const code: Plan = { id: 'code of the makers', jobs: { load: plan } };

export const codeJobs = (open: ReturnType<typeof pluggedJobs>, list: readonly Plug[] = plugs) => ({ ...code, jobs: { load: {
  ...plan,
  async run() {
    for (const { id, job } of firsts(list)) {
      const run = await open(id, job);
      if (!run?.ok) broken(`The work of ${id} did not load: ${run?.error.why ?? 'no system gives it'}`);
    }
    return { systems: firsts(list).map(({ id }) => id) } satisfies Loaded;
  },
} satisfies Job<HandAsked> } });

export function codeAhead(jobs: Pick<Jobs, 'hands' | 'request'>, list: readonly Plug[] = plugs) {
  for (let hand = 0; hand < jobs.hands; hand++) heard(jobs.request<Loaded>(code, 'load', { hand, hands: jobs.hands }, 'preview'), 'Loading the makers ahead');
  // source: OURS, what is the same in every world is made in one hand before any world asks for it
  for (const { id, jobs: of } of list) {
    const resting = typeof of === 'object' ? of.resting : undefined;
    if (!resting) continue;
    const { job, estimateMs, sector, alone } = resting;
    heard(jobs.request({ id, jobs: { [job]: { estimateMs, sector: () => sector, ...alone && { alone: () => alone } } } }, job, {}, 'preview'), 'Making ahead what ' + id + ' always needs');
  }
}

export async function codeAtRest(jobs: Pick<Jobs, 'request'>, list: readonly Plug[] = plugs) {
  for (const plug of list) {
    if (typeof plug.jobs !== 'object' || !plug.jobs.atRest) continue;
    const { job, plan } = await plug.jobs.atRest();
    await jobs.request({ id: plug.id, jobs: { [job]: plan } }, job, {}, 'perhaps');
  }
}
