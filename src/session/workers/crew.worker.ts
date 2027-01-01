import { tellDear } from '../../core/tape/dear';
import { webBandWork } from '../../engine/render/web/band-work';
import { catalogueWork } from './catalogue-work';
import { attemptAsync, succeeded, type Result } from '../../core/result';
import { sharedInput, READY, type CrewCall, type CrewNews, type CrewStep, type Fetching } from '../../engine/run/jobs/crew';
import { galaxyJobs } from '../../engine/render/web/galaxy-work';
import { supplyCatalogue } from '../../universe/catalogue/read';
import { stateAt } from '../../universe/ages/face';
import { webCatalogue, webTileJobs } from '../../engine/simulate/web/work';
import { slices } from '../../engine/run/memory/slices';
import { asksJobs } from '../../engine/run/fields/asks';
import { pluggedJobs, pluggedNews, type Run } from '../plug/jobs';

// source: measured in Node for two galaxies of seed 1, a sky of its own took each galaxy 0.6 to 2.1 s of processor to find its record again
supplyCatalogue({
  record: async ({ seed, causes, address, now }) => webCatalogue(seed, causes).recordNow(address, now.eta),
  age: async ({ seed, causes, address, how, moment }) => stateAt({ sky: webCatalogue(seed, causes), address, how }, moment),
});
const receiveInput = sharedInput();
const always = [galaxyJobs, webTileJobs, catalogueWork, webBandWork, asksJobs], run = slices(always);
const ofSystems = pluggedJobs(), newsOfSystems = pluggedNews(), running = new Map<number, Run>();

type NewsFault = { kind: 'news'; topic: string; cause: unknown };
let news: Promise<Result<void, NewsFault>> = Promise.resolve(succeeded(undefined));

const runOf = (source: string, job: string) =>
  always.some(s => s.id === source) ? succeeded(run) : ofSystems(source, job) ?? succeeded(run);

const have = new Set<string>();
async function fetched({ id, source, job }: CrewCall) {
  const name = source + ' ' + job;
  if (have.has(name) || always.some(s => s.id === source)) return runOf(source, job);
  self.postMessage({ id, fetching: true } satisfies Fetching);
  const of = await runOf(source, job);
  if (of.ok) have.add(name);
  self.postMessage({ id, fetching: false } satisfies Fetching);
  return of;
}

async function answer(call: CrewCall | CrewStep) {
  const of = 'step' in call ? succeeded(running.get(call.id) ?? run) : await fetched(call);
  if (!of.ok) return { reply: { id: call.id, error: `The work of ${of.error.system} did not load: ${of.error.why}` }, move: [] };
  running.set(call.id, of.value);
  const result = await of.value(call);
  if (!result || !('paused' in result.reply)) running.delete(call.id);
  if (result && 'made' in result.reply) {
    const dear = tellDear();
    if (dear.length) result.reply.dear = dear;
  }
  return result;
}

self.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) {
    const { topic, value } = data;
    news = news.then(previous => previous.ok
      ? attemptAsync(() => newsOfSystems(topic, value), (cause): NewsFault => ({ kind: 'news', topic, cause }))
      : previous);
    const applied = await news;
    if (!applied.ok) globalThis.reportError(new Error(`Could not apply worker news for ${applied.error.topic}`, { cause: applied.error.cause }));
    return;
  }
  if ('job' in data) receiveInput(data);
  const applied = await news;
  if (!applied.ok) {
    self.postMessage({ id: data.id, error: `Could not apply worker news for ${applied.error.topic}` });
    return;
  }
  try {
    const result = await answer(data);
    if (result) self.postMessage(result.reply, { transfer: result.move });
  } catch (why) { self.postMessage({ id: data.id, error: String(why) }); }
};
self.postMessage(READY);
