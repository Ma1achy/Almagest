import { attemptAsync, type Result } from '../../core/result';
import type { JobSource } from '../../engine/run/jobs/queue';
import { slices } from '../../engine/run/memory/slices';
import type { JobFault, Run } from '../plug/jobs';

// source: a build of 2 January 2027, every hand began with 3.6 MB of galaxies, webs and catalogues, of which one that makes ground runs nothing
export const shared: Readonly<Record<string, () => Promise<JobSource>>> = {
  galaxy: async () => (await import('../../engine/render/web/galaxy-work')).galaxyJobs,
  'web tiles': async () => (await import('../../engine/simulate/web/work')).webTileJobs,
  'catalogue addresses': async () => (await import('./catalogue-work')).catalogueWork,
  'web spectra': async () => (await import('../../engine/render/web/band-work')).webBandWork,
};

export function sharedJobs(tell?: Parameters<typeof slices>[3]) {
  const held = new Map<string, Promise<Result<Run, JobFault>>>();
  async function open(source: string, load: () => Promise<JobSource>): Promise<Result<Run, JobFault>> {
    const run = await attemptAsync(async () => slices([await load()], undefined, undefined, tell), (why): JobFault => ({ kind: 'not-loaded', system: source, why: String(why) }));
    if (!run.ok) held.delete(source);
    return run;
  }
  return (source: string): Promise<Result<Run, JobFault>> | undefined => {
    const load = shared[source];
    if (!load) return;
    let run = held.get(source);
    if (!run) held.set(source, run = open(source, load));
    return run;
  };
}
