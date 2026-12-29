// The body trace in strips by what it takes: the same picture, and no strip longer than a submit may be.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { BodyPass } from '../../src/photometric/body/pass';
import type { BodyFrame } from '../../src/photometric/body/frame';
import { GpuClock, SUBMIT_BUDGET_MS, TRACE_MS_PER_PIXEL, type BandPart, type TraceBudget } from '../../src/photometric/gpu/submit-budget';

beforeEach(() => { for (const n of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage']) vi.stubGlobal(n, new Proxy({}, { get: () => 0 })); });
afterEach(() => { vi.unstubAllGlobals(); });

interface Strip { first: number; rows: number; across: number; stamps: string }
/** A card that notes what each dispatch covers, by the bytes that its strip's buffer holds when it is sent. */
function bench(width: number, height: number) {
  const sent: Strip[][] = [], now: Strip[] = [];
  const device = {
    limits: {}, createSampler: () => ({}), createTexture: (d: { size: number[] }) => ({ width: d.size[0], height: d.size[1], destroy() {}, createView: () => ({}) }),
    createBuffer: ({ size, label }: { size: number; label?: string }) => ({ size, label, words: new Uint32Array(4), destroy() {} }), createBindGroup: (d: { entries: { resource: { buffer: { words: Uint32Array } } }[] }) => d,
    queue: { writeBuffer: (b: { label?: string; words: Uint32Array }, _at: number, data: Uint32Array) => { if (b.label === 'body strip') b.words = data.slice(); }, writeTexture() {} },
  };
  const pass = new BodyPass(device as never as GPUDevice), inside = pass as never as { made: unknown; bg: unknown; jumped: boolean };
  pass.scene = { spheres: [] } as never; pass.size(width, height); inside.made = { getBindGroupLayout: () => ({}) }; inside.bg = {};
  let groups: { entries: { resource: { buffer: { words: Uint32Array } } }[] }[] = [];
  const enc = { beginComputePass: (d: { timestampWrites?: { beginningOfPassWriteIndex?: number; endOfPassWriteIndex?: number } }) => ({ setPipeline() {}, end() {}, setBindGroup: (i: number, g: never) => { groups = [...groups]; groups[i] = g; },
    dispatchWorkgroups: (across: number, rows: number) => { now.push({ first: groups[1]!.entries[0]!.resource.buffer.words[1]! / 8, rows, across, stamps: `${d.timestampWrites?.beginningOfPassWriteIndex ?? ''}-${d.timestampWrites?.endOfPassWriteIndex ?? ''}` }); } }) } as never as GPUCommandEncoder;
  const send = () => { sent.push(now.splice(0)); };
  return { pass, inside, enc, now, sent, send };
}
const covers = (strips: Strip[]) => strips.flatMap(s => Array.from({ length: s.rows }, (_, i) => s.first + i)), upTo = (n: number) => Array.from({ length: n }, (_, i) => i);
const stamps = { querySet: {} as GPUQuerySet, beginningOfPassWriteIndex: 14, endOfPassWriteIndex: 15 };

/** Frames on a card where a pixel of row y takes `cost(y)` ms. Completions come `late` ms after the work, and several at once if they fall together. */
function card(width: number, height: number, cost: (y: number, frame: number) => number) {
  let t = 0; const clock = new GpuClock(() => t), b = bench(width, height), jobs: number[][] = [], notes: { ms: number; pixels: number; band: BandPart }[][] = [];
  const frame = async (n: number) => {
    b.sent.length = 0; const done: (() => void)[] = [], mine: typeof notes[number] = []; let before = 0;
    const trace: TraceBudget = { clock, before: () => { before++; }, cut: (ms, pixels, band) => { b.send(); mine.push({ ms, pixels, band }); clock.track(new Promise<void>(r => done.push(r)), 'trace', ms, pixels, band); } };
    b.pass.encode(b.enc, stamps, () => {}, trace); if (b.now.length) b.send();
    const took = b.sent.map(s => covers(s).reduce((a, g) => { for (let y = 8 * g; y < Math.min(height, 8 * g + 8); y++) a += width * cost(y, n); return a; }, 0));
    for (const [i, ms] of took.entries()) { t += ms; done[i]?.(); await null; await null; await null; }
    jobs.push(took); notes.push(mine); return { took, before };
  };
  return { clock, frame, b, jobs, notes, tick: (ms: number) => { t += ms; } };
}

it('without a budget, and once it is known to be short, the trace is what it was: eight strips, one after the other', async () => {
  const plain = bench(756, 472); plain.pass.encode(plain.enc, stamps); expect(plain.now.length).toBe(8); expect(covers(plain.now)).toEqual(upTo(59));
  const c = card(756, 472, () => 1e-6); for (let i = 0; i < 6; i++) await c.frame(i);
  c.clock.splitRest = false; const { before } = await c.frame(6);
  expect(before).toBe(0); expect(c.notes.at(-1)).toEqual([]); expect(c.b.sent).toEqual([plain.now]);
});
it.each([[3024, 1720], [756, 472], [1206, 2622], [64, 8], [100, 1]])('strips cover %i x %i once and in order, whatever their number', async (w, h) => {
  for (const ms of [1e-7, 1e-4, 3e-3]) {
    const c = card(w, h, () => ms);
    for (let i = 0; i < 6; i++) {
      await c.frame(i); const strips = c.b.sent.flat();
      expect(covers(strips)).toEqual(upTo(Math.ceil(h / 8))); expect(strips.every(s => s.across === Math.ceil(w / 8))).toBe(true);
      expect(strips.map(s => s.stamps).join(' ').replace(/ - /g, ' ').replace(/ -(?= )/g, '')).toMatch(strips.length === 1 ? /^14-15$/ : /^14- .*-15$/);
      expect(c.notes[i]!.reduce((a, n) => a + n.pixels, 0)).toBe(w * h); expect(c.notes[i]!.map(n => Number(n.band.first) + 2 * Number(n.band.last)).filter(Boolean)).toEqual(strips.length === 1 ? [3] : [1, 2]);
    }
  }
});
it('a planet that would hold the card for 1.6 s goes in strips within the budget, from the first picture on', async () => {
  // The bench's 109 ms at 756 x 472, on the owner's window; dearer in the middle, as a world is.
  const h = 1720, per = 109 / (756 * 472), c = card(3024, h, y => per * (.5 + 1.5 * Math.sin(Math.PI * (y + .5) / h) ** 2 / 1.5 * 1));
  for (let i = 0; i < 12; i++) await c.frame(i);
  expect(c.jobs[0]!.reduce((a, b) => a + b)).toBeGreaterThan(1200);
  for (const took of c.jobs) expect(Math.max(...took)).toBeLessThan(SUBMIT_BUDGET_MS);
  // The first are small because nobody knows; then only as many as it takes.
  expect(c.jobs[0]!.length).toBeGreaterThan(60); expect(c.jobs.at(-1)!.length).toBeLessThan(50); expect(c.jobs.at(-1)!.length).toBeGreaterThan(20);
});
it('is careful again after a jump, and does not count what was sent before it', async () => {
  let per = 1e-6; const c = card(3024, 1720, () => per); for (let i = 0; i < 8; i++) await c.frame(i); expect(c.jobs.at(-1)!.length).toBe(1);
  let done!: () => void; c.clock.track(new Promise<void>(r => { done = r; }), 'trace', 1, 100, { first: true, last: true });
  c.b.inside.jumped = true; per = 3e-4; await c.frame(8); expect(c.jobs.at(-1)!.length).toBeGreaterThan(60); expect(Math.max(...c.jobs.at(-1)!)).toBeLessThan(SUBMIT_BUDGET_MS);
  const known = c.clock.traceMs(1e6); done(); await null; await null; await null; expect(c.clock.traceMs(1e6)).toBe(known);
});
it('late answers do not make ever more strips', async () => {
  let t = 0; const clock = new GpuClock(() => t), w = 3024, h = 1720, pixels = w * h, wanted: number[] = [];
  // Every answer of a picture comes in one task, 6 ms after the last strip: the first takes all the time.
  for (let i = 0; i < 40; i++) {
    const n = Math.min(96, clock.tracePieces(pixels)), done: (() => void)[] = []; wanted.push(n);
    for (let k = 0; k < n; k++) clock.track(new Promise<void>(r => done.push(r)), 'trace', clock.traceMs(pixels / n), pixels / n, { first: k === 0, last: k === n - 1 });
    t += 400 + 6; done.forEach(d => d()); await null; await null; await null; t += 10;
  }
  expect(new Set(wanted.slice(5)).size).toBe(1); expect(wanted.at(-1)).toBeLessThanOrEqual(11);
});
it('is measured by itself also when it fits one submit, while the passes go one by one', async () => {
  const c = card(756, 472, () => 1e-5); for (let i = 0; i < 5; i++) await c.frame(i);
  expect(c.clock.splitRest).toBe(true); expect(c.notes.at(-1)!.length).toBe(1); expect(c.clock.traceMs(756 * 472)).toBeCloseTo(756 * 472 * 1e-5, 6);
  expect(TRACE_MS_PER_PIXEL).toBeGreaterThan(1e-3);
});

it('sees a jump in a cut, a turn towards a world, and a world that suddenly fills the picture; not in a slow approach', () => {
  const b = bench(1600, 1000), camera = { ...defaultCamera(1600, 1000), sensorShortMm: 24, focalLength_mm: 24, framingCrop: 1 } as CameraState, note = (eyeKm: number[], seconds = .016) => {
    b.inside.jumped = false; (b.pass as never as { noteView(f: BodyFrame, c: CameraState, s: number): void }).noteView({ eyeKm: [eyeKm], order: [{ radiusM: 6.4e6 }] } as never, camera, seconds); return b.inside.jumped; };
  note([0, 0, -1e6]); expect(note([0, 0, -1e6])).toBe(false); expect(note([0, 0, -1e6], Infinity)).toBe(true);
  expect(note([0, 0, -7e3])).toBe(true); expect(note([0, 0, -6.9e3])).toBe(false);
  expect(note([0, 0, 7e3 * 40])).toBe(false); expect(note([0, 0, -7e3])).toBe(true);
  note([0, 0, -1e6]); let jumps = 0; for (let d = 1e6; d > 6.5e3; d *= .99) jumps += Number(note([0, 0, -d])); expect(jumps).toBeLessThan(6);
});
