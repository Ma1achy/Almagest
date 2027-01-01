import { expect, it } from 'vitest';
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
  const source = { id: 'land', jobs: { deep: { estimateMs: 60000 }, page: { estimateMs: 2 } } };
  let starts = 0;
  const crew = { size: 2, stop() {}, async run() { starts++; return new Uint8Array(64); } };
  const jobs = new Jobs(crew);
  const deep = jobs.request(source, 'deep', 1, 'perhaps');
  expect(starts).toBe(0);
  const chosen = jobs.request(source, 'deep', 1, 'chosen');
  expect(starts).toBe(1);
  expect(await deep).toBe(await chosen);
  const single = new Jobs({ ...crew, size: 1 });
  const guess = single.request(source, 'page', 2, 'nearby');
  // source: queue.ts mayStart, somebody waits for this answer and nothing else is wanted, so the only hand makes it; it waited for ever before
  expect(starts).toBe(2);
  const shown = single.request(source, 'page', 2, 'screen');
  expect(await guess).toBe(await shown);
  expect(starts).toBe(2);
  jobs.stop();
  single.stop();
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
