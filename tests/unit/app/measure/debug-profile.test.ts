import { expect, it, vi } from 'vitest';
import { watchFrames } from '../../../../src/app/measure/frame/late.dev';
import { workerCrew } from '../../../../src/engine/run/jobs/crew';
import { answerFrame } from '../../../../src/session/frames';
import { FlatTime } from '../../../../src/engine/render/debug-picture/time.gpu';
import { BEFORE, FrameRing, frameRing, KEPT_FRAMES, type FrameRow } from '../../../../src/engine/run/profile/frame-ring.dev';
import { linesOf } from '../../../../src/engine/run/profile/line.dev';
import { causeOf } from '../../../../src/engine/run/profile/spike-cause.dev';
import { KEPT_SPANS, SpanLog, spanLog } from '../../../../src/engine/run/profile/span-log.dev';
import { traceOf } from '../../../../src/engine/run/profile/trace-file.dev';
import { shaders } from '../../../../src/engine/render/gpu/pipelines.gpu';
import { frameLine } from '../../../../src/session/profile/frame-line.dev';
import { spikes } from '../../../../src/session/profile/spikes.dev';

const frame = (ring: FrameRing, number: number, values: Partial<FrameRow>) => {
  const at = ring.open();
  for (const [column, value] of Object.entries({ frame: number, ...values })) ring.set(at, column as keyof FrameRow, value);
  return at;
};
const row = (values: Partial<FrameRow>) => {
  const ring = new FrameRing();
  return ring.row(frame(ring, 1, values));
};

it('keeps a late frame with those before and after it, and no other', () => {
  const ring = new FrameRing();
  for (let i = 1; i <= 30; i++) frame(ring, i, { pageMs: i === 15 ? 80 : 4, uploadMs: i === 15 ? 70 : 0 });
  ring.judge();
  expect(ring.spikes.map(s => [s.frame, s.cause, s.costMs])).toEqual([[15, 'upload', 80]]);
  expect(ring.spikes[0]!.rows.map(r => r.frame)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  expect(BEFORE).toBe(8);
  ring.judge();
  expect(ring.spikes).toHaveLength(1);
});

it('judges a frame only when those after it are written', () => {
  const ring = new FrameRing();
  frame(ring, 1, { pageMs: 90 });
  for (let i = 2; i <= 5; i++) frame(ring, i, { pageMs: 1 });
  expect(ring.spikes).toHaveLength(0);
  frame(ring, 6, { pageMs: 1 });
  expect(ring.spikes.map(s => s.rows.length)).toEqual([5]);
});

it('holds a fixed number of frames and gives the chip time to the frame that drew it', () => {
  const ring = new FrameRing();
  for (let i = 1; i <= KEPT_FRAMES + 10; i++) frame(ring, i, {});
  expect(ring.rows()).toHaveLength(KEPT_FRAMES);
  expect(ring.rows()[0]!.frame).toBe(11);
  ring.chip(20, 7);
  expect(ring.rows().filter(r => r.chipMs).map(r => [r.frame, r.chipMs])).toEqual([[20, 7]]);
});

it('names the cause by the largest measured part, and says when it does not know', () => {
  expect(causeOf(row({ pageMs: 100, collectionMs: 90 }), '')).toBe('collection');
  expect(causeOf(row({ pageMs: 3, answerMs: 400, workerMs: 20 }), '')).toBe('waiting for the worker');
  expect(causeOf(row({ pageMs: 3, answerMs: 400, workerMs: 20, longestJobMs: 390 }), 'web tiles tile')).toBe('maker web tiles tile');
  expect(causeOf(row({ pageMs: 3, answerMs: 100, workerMs: 90, makeMs: 80 }), '')).toBe('worker: making');
  expect(causeOf(row({ chipMs: 70, pageMs: 10 }), '')).toBe('chip');
  expect(causeOf(row({ longTaskMs: 100, pageMs: 30, uploadMs: 10, compiling: 2 }), '')).toBe('long task of the page');
  expect(causeOf(row({ pageMs: 40, uploadMs: 25, collectionMs: 1, compiling: 2, answerMs: 62, workerMs: 40, askMs: 20 }), '')).toBe('compiling');
  expect(causeOf(row({ pageMs: 20, answerMs: 62, workerMs: 40, askMs: 20 }), '')).toBe('not known: the largest part is waiting for the worker');
});

it('says what late frames there were, and takes another limit', () => {
  frame(frameRing, 9000, { pageMs: 40 });
  const said = () => { const told = spikes([]); if (!told.ok) throw Error('usage'); return told.value; };
  expect(said().summary).toMatch(/No frame of 1 over 50 ms/);
  expect(spikes(['over', '30']).ok).toBe(true);
  frame(frameRing, 9001, { pageMs: 40 });
  expect(said().last).toEqual([{ frame: 9001, atSeconds: 0, ms: 40, cause: 'page thread' }]);
  expect(spikes(['over', 'x']).ok).toBe(false);
  frameRing.overMs = 50;
});

it('lays a frame out as lanes and writes them as a trace', () => {
  const rows = [row({ atMs: 1000, pageMs: 10, uploadMs: 2, viewMs: 1, submitMs: 1, writtenBytes: 64, answerMs: 30, answeredAtMs: 990, workerMs: 20, askMs: 5, chipMs: 4 })];
  const lanes = linesOf(rows, [{ lane: 'maker worker 1', name: 'web tiles tile', startMs: 965, ms: 20 }, { lane: 'collection', name: 'gc', startMs: 1, ms: 2 }]);
  const lane = (name: string) => lanes.find(l => l.name === name)?.spans;
  expect(lane('page')).toEqual([{ name: 'frame 1', startMs: 990, ms: 10 }]);
  expect(lane('address worker')![0]).toMatchObject({ startMs: 970, ms: 20 });
  expect(lane('waiting')![0]).toMatchObject({ startMs: 960, ms: 10 });
  expect(lane('maker worker 1')).toHaveLength(1);
  expect(lane('collection')).toBeUndefined();
  const { traceEvents } = traceOf(lanes) as { traceEvents: { ph: string; ts?: number; dur?: number; name: string; args?: { name: string } }[] };
  expect(traceEvents.filter(e => e.ph === 'M').map(e => e.args!.name)).toContain('chip');
  expect(traceEvents.find(e => e.name === 'web tiles tile')).toMatchObject({ ph: 'X', ts: 965000, dur: 20000 });
});

it('keeps the last spans and hands each on once', () => {
  const log = new SpanLog();
  for (let i = 0; i < KEPT_SPANS + 3; i++) log.note({ lane: 'a', name: String(i), startMs: i, ms: 1 });
  const first = log.since(0);
  expect(first.spans[0]!.name).toBe('3');
  expect(log.since(first.seen).spans).toEqual([]);
});

it('writes a row for each frame of the page, with what came since the one before', () => {
  const numbers = { pageMs: 5, advanceMs: 0, prepareMs: 1, chooseMs: 1, receiveMs: 0, replies: 0, answerMs: 0, answeredAtMs: 0, workerMs: 0, late: 1 };
  const stats = { frame: 0, viewMs: 1, submitMs: 1, written: 0, uploadMs: 3 };
  const flat = { numbers, saturated: false, host: { stats }, answer: { reading: { ms: { ask: 2, choose: 3, make: 4 } } } };
  const tick = watchFrames({ flat, wantsFrame: () => true } as never), from = frameRing.frames;
  stats.frame = 1;
  tick(true);
  flat.saturated = true;
  tick(false);
  shaders.onShaderProgress!('Marks', false);
  shaders.onShaderProgress!('Marks', true);
  Object.assign(numbers, { replies: 1, answerMs: 12, workerMs: 9 });
  Object.assign(stats, { frame: 2, written: 128 });
  tick(true);
  tick(true);
  const [first, second, third] = frameRing.rows(from);
  expect([first!.frame, first!.uploadMs, first!.answerMs]).toEqual([1, 0, 0]);
  expect([second!.uploadMs, second!.writtenBytes, second!.answerMs, second!.askMs, second!.waitedChip]).toEqual([3, 128, 12, 2, 1]);
  expect([third!.answerMs, third!.writtenBytes, third!.waitedChip]).toEqual([0, 0, 0]);
  expect(frameRing.rows(from)).toHaveLength(3);
  shaders.onShaderProgress = undefined;
});


it('shows the frames that the last answer took, or a kept one by its number', () => {
  const rows = (args: string[]) => { const told = frameLine(args); return told.ok ? (told.value as { summary: string }).summary : told.error.kind; };
  frame(frameRing, 9100, { atMs: 100, pageMs: 2, answerMs: 9, answeredAtMs: 99, workerMs: 8 });
  frame(frameRing, 9101, { atMs: 120, pageMs: 2 });
  frame(frameRing, 9102, { atMs: 140, pageMs: 70, answerMs: 9, answeredAtMs: 139, workerMs: 8 });
  frame(frameRing, 9103, { atMs: 160, pageMs: 2 });
  expect(rows(['frame'])).toMatch(/^2 frames, the dearest is 9102/);
  expect(rows(['frame', '12345'])).toBe('usage');
  expect(rows(['cpu'])).toBe('usage');
});

it('gives the chip time of a frame to its row when it arrives', async () => {
  vi.stubGlobal('GPUBufferUsage', { QUERY_RESOLVE: 512, COPY_SRC: 4, COPY_DST: 8, MAP_READ: 1 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  const times = new BigUint64Array([1_000_000n, 3_500_000n]);
  const buffer = { mapAsync: async () => {}, getMappedRange: () => times.buffer, unmap() {}, destroy() {} };
  const time = new FlatTime({ createQuerySet: () => ({ destroy() {} }), createBuffer: () => buffer } as never);
  const at = frame(frameRing, 9200, {});
  time.begin(1);
  time.measure(9200);
  await time.pending;
  expect(frameRing.get(at, 'chipMs')).toBe(2.5);
  vi.unstubAllGlobals();
});

it('makes no object for a frame on time', () => {
  const ring = new FrameRing(), made = vi.spyOn(ring, 'row');
  for (let i = 1; i <= 100; i++) frame(ring, i, { pageMs: 4 });
  ring.judge();
  expect(made).not.toHaveBeenCalled();
});

it('brings what a maker did from its worker to the worker of the page, and on once', async () => {
  let say: ((e: { data: unknown }) => void) | undefined, sent = 0;
  const worker = { postMessage: (call: { id: number }) => { sent = call.id; }, terminate() {}, set onmessage(f: typeof say) { say = f; } };
  const crew = workerCrew(() => worker as unknown as Worker, 1), from = spanLog.count;
  const done = crew.run('web tiles', 'tile', {}, 1);
  say!({ data: { id: sent, made: {}, ms: 40, atMs: 5000 } });
  await done;
  expect(spanLog.since(from).spans).toEqual([{ lane: 'maker worker 1', name: 'web tiles tile', startMs: 5000, ms: 40 }]);
  crew.stop();
  const posted: { spans?: unknown[] }[] = [];
  vi.stubGlobal('self', { postMessage: (answer: { spans?: unknown[] }) => { posted.push(answer); } });
  const selection = { answer: () => ({ result: {} as { spans?: unknown[] }, transfer: [] }) };
  await answerFrame(selection as never, { debug: {} } as never, () => {});
  await answerFrame(selection as never, { debug: {} } as never, () => {});
  expect(posted.map(p => p.spans?.length)).toEqual([expect.any(Number), undefined]);
  vi.unstubAllGlobals();
});
