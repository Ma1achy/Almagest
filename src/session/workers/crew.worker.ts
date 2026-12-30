import { webBandWork } from '../../engine/render/web/band-work';
import { catalogueWork } from './catalogue-work';
import { attemptAsync, succeeded, type Result } from '../../core/result';
import { sharedInput, READY, type CrewCall, type CrewNews, type CrewStep } from '../../engine/run/jobs/crew';
import { galaxyJobs } from '../../engine/render/web/galaxy-work';
import { webTileJobs } from '../../engine/simulate/web/work';
import { slices } from '../../engine/run/memory/slices';
import { pluggedJobs, pluggedNews, type Run } from '../plug/jobs';

const receiveInput = sharedInput();
const always = [galaxyJobs, webTileJobs, catalogueWork, webBandWork], run = slices(always);
const ofSystems = pluggedJobs(), newsOfSystems = pluggedNews(), running = new Map<number, Run>();

type NewsFault = { kind: 'news'; topic: string; cause: unknown };
let news: Promise<Result<void, NewsFault>> = Promise.resolve(succeeded(undefined));

const runOf = (source: string, job: string) =>
  always.some(s => s.id === source) ? succeeded(run) : ofSystems(source, job) ?? succeeded(run);

async function answer(call: CrewCall | CrewStep) {
  const of = 'step' in call ? succeeded(running.get(call.id) ?? run) : await runOf(call.source, call.job);
  if (!of.ok) return { reply: { id: call.id, error: `The work of ${of.error.system} did not load: ${of.error.why}` }, move: [] };
  running.set(call.id, of.value);
  const result = await of.value(call);
  if (!result || !('paused' in result.reply)) running.delete(call.id);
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
