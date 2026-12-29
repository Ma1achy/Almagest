/** The worker of a page that draws ground and none of the kinds that stand on it: the planet's jobs for ground, by the same words as src/kinds/worker.ts. */
import { READY, type CrewCall, type CrewNews, type CrewStep } from '../../../engine/crew';
import { GROUND_MAP } from '../../../engine/fields/near';
import { slices } from '../../../engine/slices';
import { takeMap, type MapNote } from '../living/relief';
import { planetPlan } from '../requests';
import { groundJobs } from './work';

const run = slices([{ id: planetPlan.id, jobs: groundJobs }]);
self.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) { if (data.topic === GROUND_MAP) takeMap(data.value as MapNote); return; }
  const result = await run(data);
  if (result) self.postMessage(result.reply, { transfer: result.move });
};
self.postMessage(READY);
