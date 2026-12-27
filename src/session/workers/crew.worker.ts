import { succeeded } from '../../core/result';
import { READY, type CrewCall, type CrewNews, type CrewStep } from '../../engine/jobs/crew';
import { GROUND_MAP } from '../../engine/fields/near';
import { galaxyJobs } from '../../engine/web/galaxy-work';
import { webTileJobs } from '../../engine/web/work';
import { slices } from '../../engine/memory/slices';
import { takeMap, type MapNote } from '../../makers/worlds/living/ground/relief';
import { groundJobs, loadClimateJobs } from '../../kinds/planet/land/page/work';
import { planetPlan } from '../../kinds/planet/requests';
import { pluggedJobs, type Run } from '../plug/jobs';

const always = [galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }], run = slices(always);
const ofSystems = pluggedJobs(), running = new Map<number, Run>();
let runThing: Run | undefined, runClimate: Run | undefined;

async function climate(): Promise<Run> {
  if (!runClimate) {
    const jobs = await loadClimateJobs();
    runClimate ??= slices([{ id: planetPlan.id, jobs }]);
  }
  return runClimate;
}

async function things(): Promise<Run> {
  if (!runThing) {
    const [{ WORLD_KINDS }, { thingJobs }] = await Promise.all([import('../../kinds/world'), import('../../kinds/thing-jobs')]);
    runThing ??= slices(thingJobs(WORLD_KINDS));
  }
  return runThing;
}
const runOf = async (source: string, job: string) => source === planetPlan.id && !(job in groundJobs) ? succeeded(await climate())
  : always.some(s => s.id === source) ? succeeded(run) : ofSystems(source) ?? succeeded(await things());

async function answer(call: CrewCall | CrewStep) {
  const of = 'step' in call ? succeeded(running.get(call.id) ?? run) : await runOf(call.source, call.job);
  if (!of.ok) return { reply: { id: call.id, error: `The work of ${of.error.system} did not load: ${of.error.why}` }, move: [] };
  running.set(call.id, of.value);
  const result = await of.value(call);
  if (!result || !('paused' in result.reply)) running.delete(call.id);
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
