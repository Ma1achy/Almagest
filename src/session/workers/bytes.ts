import type { Jobs } from '../../engine/run/jobs/queue';
import { planetPlan } from '../../kinds/land/planet/requests';

export async function workerBytes(jobs: Jobs | undefined) {
  const held: Record<string, number> = {};
  const workers = await jobs?.each(planetPlan, 'held');
  workers?.forEach((counts, i) => {
    for (const [key, value] of Object.entries(counts)) held['worker ' + (i + 1) + ' ' + key] = value;
  });
  return held;
}
