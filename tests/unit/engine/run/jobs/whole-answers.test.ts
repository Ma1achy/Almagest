import { expect, it, vi } from 'vitest';
import { BoundedMap } from '../../../../../src/core/memory/cache';
import { arraysOf, arraysToGive } from '../../../../../src/engine/run/memory/buffers';
import { slices } from '../../../../../src/engine/run/memory/slices';
import { answerJobs, workerCrew, type CrewCall, type CrewPort } from '../../../../../src/engine/run/jobs/crew';
import { Jobs, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import { waterPlan } from '../../../../../src/engine/render/waters/requests';
import { groundJobs } from '../../../../../src/kinds/land/planet/land/page/work';
import { interstellarJobs } from '../../../../../src/engine/render/volume/scene/jobs';
import { spaceMapPlan } from '../../../../../src/engine/render/light/lens/sky/work';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

const sent = <T>(made: T): T => structuredClone(made, { transfer: arraysToGive(made) });

it('copies what the maker goes on reading and hands over all else', () => {
  const map = new BoundedMap<string, object>(2), held = { heights: new Float32Array([1, 2, 3]) }, own = { page: new Float32Array([4]), held };
  map.set('a', held);
  const there = sent(own);
  expect(there.held.heights).toEqual(new Float32Array([1, 2, 3]));
  expect(held.heights).toEqual(new Float32Array([1, 2, 3]));
  expect(own.page).toHaveLength(0);
});

const dry = { land: { seed: 4, inside: 4, gravity: 3.71, oldestGyr: 3.85 }, radiusM: 3390000, planet: { ...WORLDS.wet, water: 0 } };
it('answers the same a second time after the climate that a hand keeps went to the one who asked', async () => {
  const run = answerJobs([{ id: 'planet', jobs: groundJobs } as never as JobSource]), call = { id: 1, source: 'planet', job: 'dry-climate', data: dry } satisfies CrewCall;
  const first = await run(call), there = structuredClone('made' in first.reply ? first.reply.made : undefined, { transfer: first.move as ArrayBuffer[] });
  expect(arraysOf(there).length).toBeGreaterThan(0);
  const again = await run({ ...call, id: 2 });
  expect('made' in again.reply && structuredClone(again.reply.made)).toEqual(there);
});

function hands(count: number, answers = true) {
  const given: { hand: number; call: CrewCall }[] = [], ports: (CrewPort & { ended?: true })[] = [];
  vi.stubGlobal('Worker', class {});
  const crew = workerCrew(() => {
    const hand = ports.length, run = slices([echo]);
    const port: CrewPort & { ended?: true } = { terminate() { port.ended = true; }, postMessage(message, move) {
      const whole = structuredClone(message, { transfer: move ?? [] });
      if (!('job' in whole)) return;
      given.push({ hand, call: whole });
      if (answers) void run(whole).then(result => { if (result && !port.ended) port.onmessage?.({ data: result.reply } as MessageEvent); });
    } };
    ports.push(port);
    return port;
  }, count);
  return { crew, given, ports };
}
const echo: JobSource = { id: 'waters', jobs: { surf: { ...waterPlan.jobs.surf, run: () => ({ made: true }) }, lace: { ...waterPlan.jobs.lace, run: () => ({ made: true }) } } };

it('answers a question without data, and leaves no hand behind that waits for it', async () => {
  const { crew, ports } = hands(2), jobs = new Jobs(crew);
  await expect(Promise.all([jobs.request(waterPlan, 'surf', undefined, 'going'), jobs.request(waterPlan, 'lace', undefined, 'going')])).resolves.toEqual([{ made: true }, { made: true }]);
  expect(crew.available!(undefined, undefined, false, false)).toBe(true);
  expect(ports.some(port => port.ended)).toBe(false);
  crew.stop();
  vi.unstubAllGlobals();
});

// source: crew.ts mayRestart, what was handed over with the question went with the hand, so its asker makes the question anew; all else goes whole to the next hand
it('gives the whole question to the next hand when one is lost, and sends none whose arrays went with it', async () => {
  const { crew, given, ports } = hands(1, false), shared = { soil: new Float32Array([1, 2]) }, ways = () => new Float32Array([5, 6]);
  const lost = (at: number) => ports[at]!.onerror!({ message: 'lost' } as ErrorEvent);
  void crew.run('planet', 'relief', { preview: shared, level: 3 }, 12, undefined, undefined, undefined, undefined, undefined, 'preview').catch(() => {});
  void crew.run('planet', 'relief', { preview: shared, level: 4 }, 12, undefined, undefined, undefined, undefined, undefined, 'preview').catch(() => {});
  expect(given.map(({ call }) => 'preview' in (call.data as object))).toEqual([true, false]);
  lost(0);
  const anew = given.filter(({ hand }) => hand === 1);
  expect(anew).toHaveLength(2);
  expect(anew[0]!.call.data).toEqual({ preview: shared, level: 3 });
  const asks = [[interstellarJobs.jobs.matter.move, { older: [[ways()]] }], [spaceMapPlan.jobs.band.move, { ways: ways() }]] as const;
  for (const [n, [move, ask]] of asks.entries()) {
    const gone = crew.run('moved', String(n), ask, 600, undefined, undefined, move(ask as never)).then(() => '', String);
    lost(ports.length - 1);
    expect(await gone).toContain('lost');
  }
  expect(given.filter(({ call }) => call.source === 'moved')).toHaveLength(2);
  crew.stop();
  vi.unstubAllGlobals();
});
