import { heard, noteFault } from '../../../../core/workers/spawn';
import { skyTable, type SkyAsk, type SkySoon, type SkyTable } from '../../../../core/physics/light/sky-table';
import { BoundedMap } from '../../../../core/memory/cache';
import { attemptAsync } from '../../../../core/result';
import { hasWorkers, work } from '../../../run/jobs';
import type { Plan } from '../../../run/jobs/queue';

// source: measured with node on an M3 at half its clock, nine bands: 250 to 480 ms
const plan = { id: 'sky', jobs: { table: { estimateMs: 250, keep: 'sky-table-1', remember: true } } } satisfies Plan;

export const skyJobs = [{ ...plan, jobs: { table: { ...plan.jobs.table, run: (ask: SkyAsk): SkyTable => skyTable(ask) } } }];

const coming = new BoundedMap<string, SkyTable | 'coming'>(32);
async function ask(key: string, wanted: SkyAsk) {
  const made = await attemptAsync(() => work().request<SkyTable>(plan, 'table', wanted, 'screen'), why => ({ kind: 'sky', why: String(why) } as const));
  if (made.ok) { coming.set(key, made.value); return; }
  noteFault('Could not make the light of a sky beside the page. Making it here.', made.error.why);
  coming.set(key, skyTable(wanted));
}
export const skySoon: SkySoon = wanted => {
  if (!hasWorkers()) return skyTable(wanted);
  const key = JSON.stringify(wanted), known = coming.get(key);
  if (known) return known;
  coming.set(key, 'coming');
  heard(ask(key, wanted), 'The light of a sky');
  return 'coming';
};
