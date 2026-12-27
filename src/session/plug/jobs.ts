import { attemptAsync, type Result } from '../../core/result';
import { slices } from '../../engine/memory/slices';
import { plugs } from './cards';
import type { Plug } from './contract';

export type Run = ReturnType<typeof slices>;
export interface JobFault { readonly kind: 'not-loaded'; readonly system: string; readonly why: string }

export function pluggedJobs(list: readonly Plug[] = plugs) {
  const held = new Map<string, Promise<Result<Run, JobFault>>>();
  async function open(plug: Plug): Promise<Result<Run, JobFault>> {
    const run = await attemptAsync(async () => slices(await plug.jobs!()), (why): JobFault => ({ kind: 'not-loaded', system: plug.name, why: String(why) }));
    if (!run.ok) held.delete(plug.id);
    return run;
  }
  return (source: string): Promise<Result<Run, JobFault>> | undefined => {
    const plug = list.find(p => p.jobs && (source === p.id || source.startsWith(p.id + '/')));
    if (!plug) return;
    if (!held.has(plug.id)) held.set(plug.id, open(plug));
    return held.get(plug.id);
  };
}
