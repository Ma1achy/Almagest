import { READY, type CrewCall, type CrewNews, type CrewStep } from '../../engine/crew';
import { GROUND_MAP } from '../../engine/fields/near';
import { galaxyJobs } from '../../engine/galaxy-work';
import { webTileJobs } from '../../engine/web-work';
import { slices } from '../../engine/slices';
import { takeMap, type MapNote } from '../../kinds/planet/living/relief';
import { groundJobs } from '../../kinds/planet/land/work';
import { planetPlan } from '../../kinds/planet/requests';

const always = [galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }], run = slices(always);
const thingCalls = new Set<number>();
let runThing: ReturnType<typeof slices> | undefined;

async function answer(call: CrewCall | CrewStep) {
  if ('step' in call ? !thingCalls.has(call.id) : always.some(s => s.id === call.source)) return run(call);
  thingCalls.add(call.id);
  if (!runThing) {
    const [{ WORLD_KINDS }, { thingJobs }] = await Promise.all([import('../../kinds/world'), import('../../kinds/thing-jobs')]);
    runThing = slices(thingJobs(WORLD_KINDS));
  }
  const result = await runThing(call);
  if (!result || !('paused' in result.reply)) thingCalls.delete(call.id);
  return result;
}

self.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) { if (data.topic === GROUND_MAP) takeMap(data.value as MapNote); return; }
  try {
    const result = await answer(data);
    if (result) self.postMessage(result.reply, { transfer: result.move });
  } catch (why) { self.postMessage({ id: data.id, error: String(why) }); }
};
self.postMessage(READY);
