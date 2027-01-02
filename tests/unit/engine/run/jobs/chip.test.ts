import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { Chip, serveChip, type ChipHand } from '../../../../../src/engine/run/jobs/chip';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';

const heard = () => new Promise(done => { setTimeout(done, 5); });

it('makes on the page what the queue asks of its chip, once the program is open', async () => {
  const { port1, port2 } = new MessageChannel(), opened: string[] = [];
  let hand: ChipHand | undefined = { async open(program) { opened.push(program); }, make: async (program, ask) => ({
    texels: new TextEncoder().encode(program + JSON.stringify(ask)).buffer as ArrayBuffer, ...program === 'sand' && { chipMs: 1.25 },
  }) };
  serveChip(port1, () => hand);
  const chip = new Chip(port2);
  expect(chip.has('sand')).toBe(false);
  chip.open('sand');
  chip.open('sand');
  await heard();
  expect(chip.has('sand')).toBe(true);
  expect(opened).toEqual(['sand']);
  expect(chip.estimateMs('sand')).toBeUndefined();
  const made = await chip.make('sand', { i: 3 }, 1);
  expect(made.ok && new TextDecoder().decode(made.value.texels)).toBe('sand{"i":3}');
  expect(chip.estimateMs('sand')).toBe(1.25);
  await chip.make('rock', { i: 3 }, 1);
  expect(chip.estimateMs('rock')).toBeUndefined();
  hand = undefined;
  expect(await chip.make('sand', { i: 4 }, 1)).toEqual(failed({ kind: 'chip', why: 'The page has no chip now' }));
  port1.close();
  port2.close();
});

it('begins work that has a hand of its own while every hand of the crew is held, and holds none of theirs', async () => {
  const crew: string[] = [], own: number[] = [];
  const jobs = new Jobs({ size: 2, available: () => crew.length < 2, stop() {}, run: (_, job) => { crew.push(job); return new Promise(() => undefined); } });
  const long = { id: 'crew', jobs: { long: { estimateMs: 500 } } };
  const chip = { id: 'chip', jobs: { sheet: { estimateMs: 2 } }, run: async (_: string, data: unknown, errorPx = 0) => { own.push(errorPx); return succeeded(data); } };
  for (let n = 0; n < 3; n++) void jobs.request(long, 'long', { n }, 'screen').catch(() => undefined);
  const made = await Promise.all([0, 1, 2].map(n => jobs.request(chip, 'sheet', { n }, 'screen', undefined, () => 5 + n)));
  expect(own.sort()).toEqual([5, 6, 7]);
  expect(made).toEqual([0, 1, 2].map(n => succeeded({ n })));
  expect(crew).toEqual(['long', 'long']);
  jobs.stop();
});

it('transfers weather fields once and returns page identities, cancellation and release without a readback', async () => {
  const { port1, port2 } = new MessageChannel(), chip = new Chip(port2);
  const stop = new AbortController(), pages: number[][] = [];
  let release!: (id: number) => void;
  const released = new Promise<number>(done => { release = done; });
  const hand: ChipHand = {
    async open() {},
    async make() { return { texels: new ArrayBuffer(0) }; },
    async sky(_id, request, signal, page) {
      expect([...(request as { fields: Float32Array }).fields]).toEqual([1, 2, 3]);
      page(1);
      await new Promise<void>(done => signal.addEventListener('abort', () => done(), { once: true }));
      return failed({ kind: 'chip', why: 'Sky withdrawn' });
    },
    releaseSky: release,
  };
  serveChip(port1, () => hand);
  try {
    const fields = Float32Array.of(1, 2, 3);
    const answer = chip.laySky({ fields }, [fields.buffer], stop.signal, (id, index) => {
      pages.push([id, index]);
      stop.abort();
    });
    expect(fields.byteLength).toBe(0);
    const { id, result } = await answer;
    expect(pages).toEqual([[id, 1]]);
    expect(result).toEqual(failed({ kind: 'chip', why: 'Sky withdrawn' }));
    chip.releaseSky(id);
    expect(await released).toBe(id);
  } finally {
    port1.close();
    port2.close();
  }
});
