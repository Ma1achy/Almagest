import { broken } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { Job, Jobs, Plan } from '../../engine/run/jobs/queue';
import { plugs } from './cards';
import type { Plug } from './contract';
import type { pluggedJobs } from './jobs';

interface HandAsked { readonly hand: number; readonly hands: number }
interface Loaded { readonly systems: readonly string[] }
type When = 'first' | 'later';

const named = (list: readonly Plug[], when: When) => list.flatMap(({ id, jobs }) => {
  const job = typeof jobs === 'object' ? jobs[when] : undefined;
  return job === undefined || typeof jobs !== 'object' ? [] : [{ id, job, reads: jobs.reads }];
});

const sector = ({ hand, hands }: HandAsked) => (hand + 0.5) / hands;
const plans = {
  // source: the code of the land and of its pages, in Node on a resting machine (1 January 2027)
  load: { first: true as const, estimateMs: 250, sector },
  // source: ESTIMATE, the seas, the globe and the first air of a world; 3.6 MB a hand more than the 1.9 MB of `load`, by the bundle of 2 January 2027
  later: { inPieces: true as const, estimateMs: 300, sector },
};
const code: Plan = { id: 'code of the makers', jobs: plans };

export function codeJobs(open: ReturnType<typeof pluggedJobs>, list: readonly Plug[] = plugs) {
  const loads = (when: When) => async (): Promise<Loaded> => {
    for (const { id, job, reads } of named(list, when)) {
      const run = await open(id, job);
      if (!run?.ok) broken(`The work of ${id} did not load: ${run?.error.why ?? 'no system gives it'}`);
      await reads?.();
    }
    return { systems: named(list, when).map(({ id }) => id) };
  };
  return { ...code, jobs: { load: { ...plans.load, run: loads('first') } satisfies Job<HandAsked>, later: { ...plans.later, run: loads('later') } satisfies Job<HandAsked> } };
}

export function codeAhead(jobs: Pick<Jobs, 'hands' | 'request'>, list: readonly Plug[] = plugs) {
  // source: a jump to the Moon on the chip (2 January 2027), behind all that the far web still wanted the code had come to no hand in some 20 s, and the jump waited for it; one hand after another has it now, so that the others go on meanwhile
  const load = async () => { for (let hand = 0; hand < jobs.hands; hand++) await jobs.request<Loaded>(code, 'load', { hand, hands: jobs.hands }, 'screen'); };
  heard(load(), 'Loading the makers ahead');
  // source: OURS, what is the same in every world is made in one hand before any world asks for it
  for (const { id, jobs: of } of list) {
    const resting = typeof of === 'object' ? of.resting : undefined;
    if (!resting) continue;
    const { job, estimateMs, sector, alone } = resting;
    heard(jobs.request({ id, jobs: { [job]: { estimateMs, sector: () => sector, ...alone && { alone: () => alone } } } }, job, {}, 'preview'), 'Making ahead what ' + id + ' always needs');
  }
}

export async function codeAtRest(jobs: Pick<Jobs, 'hands' | 'request'>, list: readonly Plug[] = plugs) {
  for (let hand = 0; hand < jobs.hands; hand++) await jobs.request<Loaded>(code, 'later', { hand, hands: jobs.hands }, 'perhaps');
  for (const plug of list) {
    if (typeof plug.jobs !== 'object' || !plug.jobs.atRest) continue;
    const { job, plan } = await plug.jobs.atRest();
    await jobs.request({ id: plug.id, jobs: { [job]: plan } }, job, {}, 'perhaps');
  }
}
