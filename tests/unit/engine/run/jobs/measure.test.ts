import { expect, it } from 'vitest';
import { WorkMeasures } from '../../../../../src/engine/run/jobs/measure';
import type { Reason } from '../../../../../src/engine/run/jobs/priority';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { Memory } from '../../../../../src/engine/run/memory/usage';

it('counts visible error until the next picture, work, and the first use of a guess', async () => {
  let ms = 0;
  const clock = () => ms;
  const source = { id: 'land', jobs: { tile: { estimateMs: 2, remember: true } } };
  const jobs = new Jobs({ size: 2, stop() {}, async run() { ms += 4; return new Uint8Array(32); } },
    undefined, undefined, new Memory(4096, 60000, clock), clock);
  jobs.stamp(0);
  const tile = { level: 3 };
  const first = jobs.request(source, 'tile', tile, 'screen', undefined, () => 5);
  jobs.shown();
  await first;
  jobs.stamp(250);
  await jobs.request(source, 'tile', { level: 4 }, 'perhaps', undefined, () => 10);
  jobs.shown();
  for (let repeat = 0; repeat < 2; repeat++) await jobs.request(source, 'tile', { level: 4 }, 'screen');
  jobs.stamp(300250);
  expect(jobs.status().ahead).toMatchObject({ workMs: 4, latePxS: 1, hits: 2, guesses: 1, used: 1, usedShare: 1,
    makers: [{ maker: 'land/tile', level: 3, made: 1, ms: 4, bytes: 32 }, { level: 4, hits: 2, used: 1 }] });
  jobs.stop();
});

it('uses worker times and the parent, date span and changed inputs of each maker', async () => {
  const { jobKey } = await import('../../../../../src/engine/run/jobs/queue');
  const { makerMs } = await import('../../../../../src/engine/run/jobs/measure');
  const memory = new Memory(4096, 60000, () => 0);
  const jobs = new Jobs({ size: 2, stop() {}, async run() {
    const value = new Uint8Array(42);
    makerMs.set(value, 7);
    return value;
  } }, undefined, undefined, memory);
  const source = { id: 'sky', jobs: { tile: { estimateMs: 1, remember: true,
    key: () => 'place', piece: ({ level, date, seed }: { level: number; date: number; seed: number }) =>
      ({ level, span: String(Math.floor(date / 10)), inputs: [String(seed)] }) } } };
  const a = { level: 0, seed: 7, date: 20 };
  const first = await jobs.request(source, 'tile', a, 'perhaps');
  expect(memory.usage().guessedBytes).toBeGreaterThan(0);
  expect(await jobs.request(source, 'tile', { ...a, date: 26 }, 'screen')).toBe(first);
  expect(memory.usage().guessedBytes).toBe(0);
  expect(memory.usage().coarseBytes).toBeGreaterThan(0);
  for (const other of [{ seed: 8 }, { date: 30 }, { level: 1 }])
    expect(jobKey(source, 'tile', { ...a, ...other })).not.toBe(jobKey(source, 'tile', a));
  expect(jobs.status().ahead.makers[0]).toMatchObject({ ms: 7, bytes: 42, made: 1 });
  jobs.stop();
});

it('reserves the last hand and waits for a chosen destination before starting long unsliced guesses', async () => {
  const source = { id: 'land', jobs: { deep: { estimateMs: 60000 }, guess: { estimateMs: 4000 }, page: { estimateMs: 2 } } };
  const crewOf = (size: number) => {
    const begun: string[] = [], ends: (() => void)[] = [];
    const jobs = new Jobs({ size, stop() {}, run(_, job, data) { begun.push(job + String(data)); return new Promise<object>(done => { ends.push(() => { done(new Uint8Array(64)); }); }); } });
    const ask = (job: string, n: number, reason: Reason) => jobs.request(source, job, n, reason);
    return { jobs, begun, ask, async end(n: number) { ends[n]!(); await new Promise(done => { setTimeout(done, 0); }); } };
  };
  const two = crewOf(2), deep = two.ask('deep', 1, 'perhaps');
  expect(two.begun).toEqual([]);
  const chosen = two.ask('deep', 1, 'chosen');
  expect(two.begun).toEqual(['deep1']);
  void two.ask('guess', 2, 'nearby');
  expect(two.begun, 'the last hand stays free for the picture').toEqual(['deep1']);
  void two.ask('page', 3, 'screen');
  expect(two.begun).toEqual(['deep1', 'page3']);
  await two.end(0);
  expect(await deep).toBe(await chosen);
  expect(two.begun, 'no guess while the picture wants something').toEqual(['deep1', 'page3']);
  await two.end(1);
  expect(two.begun).toEqual(['deep1', 'page3', 'guess2']);
  await two.end(2);

  const one = crewOf(1);
  void one.ask('page', 1, 'screen');
  const guess = one.ask('guess', 2, 'nearby');
  void one.ask('deep', 3, 'chosen');
  void one.ask('page', 4, 'screen');
  await one.end(0);
  await one.end(1);
  expect(one.begun, 'the picture first, then the chosen place').toEqual(['page1', 'page4', 'deep3']);
  await one.end(2);
  expect(one.begun, 'whoever waits for a guess is answered once nothing else is wanted').toEqual(['page1', 'page4', 'deep3', 'guess2']);
  await one.end(3);
  expect(await guess).toBeInstanceOf(Uint8Array);
  two.jobs.stop();
  one.jobs.stop();
});

it('charges a guessed page to used memory when the picture consumes it without a new request', async () => {
  const memory = new Memory(2048, 1000, () => 0);
  const page = new Uint8Array(20);
  const jobs = new Jobs({ size: 2, stop() {}, async run() { return { page }; } }, undefined, undefined, memory);
  await jobs.request({ id: 'land', jobs: { patch: { estimateMs: 2, remember: true } } }, 'patch', { level: 1 }, 'perhaps');
  expect(memory.usage().guessedBytes).toBeGreaterThan(0);
  jobs.measures.used(page);
  expect(memory.usage().guessedBytes).toBe(0);
  jobs.stop();
});

it('reports the ledger size of plain records without transferable buffers', async () => {
  const memory = new Memory(2048, 1000, () => 0);
  const record = { seed: 1, bodies: [{ radiusM: 100 }] };
  const jobs = new Jobs({ size: 2, stop() {}, async run() { return record; } }, undefined, undefined, memory);
  await jobs.request({ id: 'star', jobs: { record: { estimateMs: 2, remember: true } } }, 'record', 1, 'screen');
  expect(jobs.status().ahead.makers[0]?.bytes).toBe(JSON.stringify(record).length * 2);
  jobs.stop();
});

it('registers ahead and prints the live worker measurements or a named reason', async () => {
  const { verbNamed } = await import('../../../../../src/session/plug/register');
  const found = verbNamed('ahead');
  expect(found).toBeDefined();
  const card = found!.card;
  expect(await card.answer({} as never)).toMatchObject({ ok: false, error: { kind: 'usage' } });
  const jobs = new Jobs({ size: 2, stop() {}, async run() { return new Uint8Array(3); } });
  await jobs.request({ id: 'sky', jobs: { stars: { estimateMs: 2 } } }, 'stars', { level: 2 }, 'screen');
  const read = (value: unknown) => card.answer({ live: {
    async turn() {}, async inquire(ask: unknown) {
      expect(ask).toEqual({ of: 'late' });
      return { ok: true, value };
    },
  } } as never);
  expect(await read({})).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(await read({ queue: jobs.status() })).toEqual({ ok: true, value: jobs.status().ahead });
  jobs.stop();
});

it('plans the work on a world by what it took there, at another level too, and on a new world by what it took on the last', () => {
  const measures = new WorkMeasures(), icy = {}, rocky = {}, relief = (level: number) => measures.row('planet', 'relief', { level });
  expect(measures.tookMs(relief(9), icy)).toBeUndefined();
  measures.learn(relief(9), icy, 12);
  measures.learn(relief(9), rocky, 120);
  expect([9, 10].map(level => measures.tookMs(relief(level), icy))).toEqual([12, 12]);
  expect([9, 10].map(level => measures.tookMs(relief(level), rocky))).toEqual([120, 120]);
  measures.learn(relief(10), rocky, 200);
  expect(measures.tookMs(relief(10), rocky)).toBe(200);
  expect(measures.tookMs(relief(9), rocky)).toBe(120);
  expect(measures.tookMs(relief(9), {})).toBe(140);
  expect(measures.tookMs(measures.row('planet', 'patch', { level: 9 }), rocky)).toBeUndefined();
});
