import { BoundedMap } from '../../core/memory/cache';
import { attemptAsync, type Result } from '../../core/result';
import { slices } from '../../engine/run/memory/slices';
import { plugs } from './cards';
import type { JobPlug, Plug, TakeFor } from './contract';
import { facesFor } from './faces';

export type Run = ReturnType<typeof slices>;
export interface JobFault { readonly kind: 'not-loaded'; readonly system: string; readonly why: string }

const jobPlug = (plug: Plug): JobPlug | undefined => typeof plug.jobs === 'object' ? plug.jobs : undefined;

export const giverOf = (list: readonly Plug[], source: string) => list.find(p => p.jobs && (source === p.id || source.startsWith(p.id + '/')))
  ?? list.find(p => jobPlug(p)?.fallback);

export function pluggedJobs(list: readonly Plug[] = plugs, tell?: Parameters<typeof slices>[3]) {
  const all = list === plugs ? plugs : [...list, ...plugs.filter(p => !list.some(item => item.id === p.id))];
  const held = new Map<string, Promise<Result<Run, JobFault>>>();
  // source: OURS, a hand hears of no change, so what it read of a dated world stands for every job of every kind; the universes of a visit and of a few comparisons
  const faces = new BoundedMap<string, ReturnType<typeof facesFor>>(4);
  async function open(key: string, plug: Plug, group?: 'eager' | 'rest'): Promise<Result<Run, JobFault>> {
    const takeFor: TakeFor = universe => faces.getOrMake(JSON.stringify([universe.seed, universe.how]), () => facesFor(all, universe, true))(plug);
    const load = () => typeof plug.jobs === 'function' ? plug.jobs(takeFor) : plug.jobs!.open(group, takeFor);
    const run = await attemptAsync(async () => slices(await load(), undefined, undefined, tell), (why): JobFault => ({ kind: 'not-loaded', system: plug.name, why: String(why) }));
    if (!run.ok) held.delete(key);
    return run;
  }
  return (source: string, job?: string): Promise<Result<Run, JobFault>> | undefined => {
    const plug = giverOf(list, source);
    if (!plug) return;
    const eager = jobPlug(plug)?.eager;
    const group: 'eager' | 'rest' | undefined = eager ? (job !== undefined && eager.includes(job) ? 'eager' : 'rest') : undefined;
    const key = group ? `${plug.id}:${group}` : plug.id;
    if (!held.has(key)) held.set(key, open(key, plug, group));
    return held.get(key);
  };
}

export function pluggedNews(list: readonly Plug[] = plugs) {
  return async (topic: string, value: unknown) => {
    for (const plug of list) {
      const jobs = jobPlug(plug);
      if (jobs?.news && jobs.topics?.includes(topic)) await jobs.news(topic, value);
    }
  };
}
