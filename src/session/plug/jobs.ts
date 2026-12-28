import { attemptAsync, type Result } from '../../core/result';
import { slices } from '../../engine/run/memory/slices';
import { plugs } from './cards';
import type { JobPlug, Plug } from './contract';

export type Run = ReturnType<typeof slices>;
export interface JobFault { readonly kind: 'not-loaded'; readonly system: string; readonly why: string }

const jobPlug = (plug: Plug): JobPlug | undefined => typeof plug.jobs === 'object' ? plug.jobs : undefined;

export function pluggedJobs(list: readonly Plug[] = plugs) {
  const held = new Map<string, Promise<Result<Run, JobFault>>>();
  async function open(key: string, plug: Plug, group?: 'eager' | 'rest'): Promise<Result<Run, JobFault>> {
    const load = () => typeof plug.jobs === 'function' ? plug.jobs() : plug.jobs!.open(group);
    const run = await attemptAsync(async () => slices(await load()), (why): JobFault => ({ kind: 'not-loaded', system: plug.name, why: String(why) }));
    if (!run.ok) held.delete(key);
    return run;
  }
  return (source: string, job?: string): Promise<Result<Run, JobFault>> | undefined => {
    const plug = list.find(p => p.jobs && (source === p.id || source.startsWith(p.id + '/')))
      ?? list.find(p => jobPlug(p)?.fallback);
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
