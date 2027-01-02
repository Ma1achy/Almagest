import { tellCode, tellDear } from '../../core/tape/dear';
import { profileMs } from '../../core/tape/profile';
import { attemptAsync, succeeded, type Result } from '../../core/result';
import { sharedInput, READY, type CrewCall, type CrewNews, type CrewStep, type Fetching, type Waiting } from '../../engine/run/jobs/crew';
import { supplyCatalogue, type CatalogueReader } from '../../universe/catalogue/read';
import { slices } from '../../engine/run/memory/slices';
import { asksJobs } from '../../engine/run/fields/asks';
import { codeJobs } from '../plug/code';
import { sharedJobs } from './shared-jobs';
import { pluggedJobs, pluggedNews, type Run } from '../plug/jobs';

const scope = self;
// source: measured in Node for two galaxies of seed 1, a sky of its own took each galaxy 0.6 to 2.1 s of processor to find its record again
const catalogueHere = () => import('../../universe/catalogue/here').then(({ searchesHere }) => reader ??= searchesHere());
let reader: CatalogueReader | undefined;
supplyCatalogue({ record: async ask => (await catalogueHere()).record(ask), age: async ask => (await catalogueHere()).age(ask) });
const receiveInput = sharedInput();
const tell = (news: Waiting) => { scope.postMessage(news); };
const ofSystems = pluggedJobs(undefined, tell), newsOfSystems = pluggedNews(), running = new Map<number, Run>(), names = new Map<number, string>();
const ofAll = sharedJobs(tell), always = [asksJobs, codeJobs(ofSystems)], run = slices(always, undefined, undefined, tell);

type NewsFault = { kind: 'news'; topic: string; cause: unknown };
let news: Promise<Result<void, NewsFault>> = Promise.resolve(succeeded(undefined));

const runOf = (source: string, job: string) =>
  always.some(s => s.id === source) ? succeeded(run) : ofAll(source) ?? ofSystems(source, job) ?? succeeded(run);

const have = new Set<string>();
async function fetched({ id, source, job }: CrewCall) {
  const name = source + ' ' + job;
  if (have.has(name) || always.some(s => s.id === source)) return runOf(source, job);
  scope.postMessage({ id, fetching: true } satisfies Fetching);
  const of = await runOf(source, job);
  if (of.ok) have.add(name);
  scope.postMessage({ id, fetching: false } satisfies Fetching);
  return of;
}

const ended = (id: number) => { running.delete(id); names.delete(id); };
async function answer(call: CrewCall | CrewStep, receivedMs: number) {
  if ('job' in call) names.set(call.id, call.source + '/' + call.job);
  const of = 'step' in call ? succeeded(running.get(call.id) ?? run) : await fetched(call);
  if (!of.ok) { ended(call.id); return { reply: { id: call.id, error: `The work of ${of.error.system} did not load: ${of.error.why}` }, move: [] }; }
  running.set(call.id, of.value);
  const result = await of.value(call);
  if (!result || !('paused' in result.reply)) ended(call.id);
  if (result && 'made' in result.reply) {
    Object.assign(result.reply, { receivedMs, madeAtMs: performance.timeOrigin + profileMs() });
    const code = tellCode([...new Set(names.values())].join(', ')), dear = [...code ? [code] : [], ...tellDear()];
    if (dear.length) result.reply.dear = dear;
  }
  return result;
}

scope.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) {
    const { topic, value } = data;
    news = news.then(previous => previous.ok
      ? attemptAsync(() => newsOfSystems(topic, value), (cause): NewsFault => ({ kind: 'news', topic, cause }))
      : previous);
    const applied = await news;
    if (!applied.ok) globalThis.reportError(new Error(`Could not apply worker news for ${applied.error.topic}`, { cause: applied.error.cause }));
    return;
  }
  const receivedMs = performance.timeOrigin + profileMs();
  if ('job' in data) receiveInput(data);
  const applied = await news;
  if (!applied.ok) {
    scope.postMessage({ id: data.id, error: `Could not apply worker news for ${applied.error.topic}` });
    return;
  }
  try {
    const result = await answer(data, receivedMs);
    if (result) scope.postMessage(result.reply, { transfer: result.move });
  } catch (why) { ended(data.id); scope.postMessage({ id: data.id, error: String(why) }); }
};
tellCode();
scope.postMessage(READY);
