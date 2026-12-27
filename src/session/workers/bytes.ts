import type { Jobs } from '../../engine/jobs';
import { planetPlan } from '../../kinds/planet/requests';

/** What each worker of a queue says that it holds, bytes. */
export async function workerBytes(jobs: Jobs | undefined) {
  const held: Record<string, number> = {};
  const workers = await jobs?.each(planetPlan, 'held');
  workers?.forEach((counts, i) => {
    for (const [key, value] of Object.entries(counts)) held['worker ' + (i + 1) + ' ' + key] = value;
  });
  return held;
}
