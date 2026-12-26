import { READY, type CrewCall, type CrewNews, type CrewStep } from '../../engine/crew';
import { GROUND_MAP } from '../../engine/fields/near';
import { galaxyJobs } from '../../engine/galaxy-work';
import { webTileJobs } from '../../engine/web-work';
import { slices } from '../../engine/slices';
import { takeMap, type MapNote } from '../../kinds/planet/living/relief';
import { groundJobs } from '../../kinds/planet/land/work';
import { planetPlan } from '../../kinds/planet/requests';

const run = slices([galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }]);
self.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) { if (data.topic === GROUND_MAP) takeMap(data.value as MapNote); return; }
  const result = await run(data);
  if (result) self.postMessage(result.reply, { transfer: result.move });
};
self.postMessage(READY);
