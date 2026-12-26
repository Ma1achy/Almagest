import { describe, expect, it } from 'vitest';
import { belongs } from '../../../src/app/measure/modules';
import { Tap, caller, type TapOptions } from '../../../src/app/measure/tap';
import { account, cover, frameGpuMs } from '../../../src/app/measure/timeline';
import { madeUpDevice } from './made-up-device';

function engine(d: GPUDevice) {
  const pipe = (label: string, entryPoint: string) => d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ label, code: '' }), entryPoint } });
  const march = pipe('dust march', 'ks_dense1'), prim = pipe('dust march', 'ks_prim'), tone = pipe('look', 'main'), page = pipe('closure settle', 'main'), buffer = d.createBuffer({ size: 1000, usage: 0 });
  return { frame(o: { page?: boolean } = {}) {
    d.queue.writeBuffer(buffer, 0, new Float32Array(25)); const e = d.createCommandEncoder(); let p = e.beginComputePass({ label: 'dust-volume' }); p.setPipeline(march); p.dispatchWorkgroups(4, 2); p.setPipeline(prim); p.dispatchWorkgroups(1); p.end();
    if (o.page) { p = e.beginComputePass(); p.setPipeline(page); p.dispatchWorkgroups(1); p.end(); }
    p = e.beginComputePass({ label: 'look' }); p.setPipeline(tone); p.dispatchWorkgroups(1); p.end(); d.queue.submit([e.finish()]);
  } };
}
const cost = ({ pipeline }: { pipeline: string }) => ({ 'dust march/ks_dense1': 6, 'dust march/ks_prim': 2, 'look/main': 1, 'closure settle/main': 5 })[pipeline] ?? 1;
async function profile(o: Parameters<typeof madeUpDevice>[0], options: TapOptions, frames = 10, each: (i: number) => { page?: boolean } = () => ({})) {
  const m = madeUpDevice({ cost, ...o }), tap = new Tap(m.device, { now: m.page, ...options }), e = engine(m.device);
  for (let i = 0; i < frames; i++) { tap.begin(i); e.frame(each(i)); tap.end(); await Promise.resolve(); await Promise.resolve(); } return { m, tap, records: await tap.finish() };
}

describe('tap', () => {
  it('stamps every pass without the engine knowing, and names it by its pipelines', async () => {
    const { records } = await profile({}, { stamps: true }), a = account(records);
    expect(a.passes.map(p => [p.name, p.module, p.span.p50, p.perFrame])).toEqual([['dust-volume (ks_dense1 + ks_prim)', 'march', 8, 1], ['look (main)', 'look', 1, 1]]);
    expect(a.account).toEqual({ frameMs: 9, coveredMs: 9, overlapMs: 0, gapMs: 0, unaccountedMs: 0 }); expect(records.map(frameGpuMs)).toEqual(Array(10).fill(9)); expect(a.stamped).toBe(10);
    expect(a.counters).toMatchObject({ passes: 2, dispatches: 3, workgroups: 10, submissions: 1, 'bytes uploaded': 100 }); expect(records[0]!.bytes).toEqual({ other: 100 });
  });
  it('gives what the frame does not account for its own line, and overlap too', async () => {
    const { records } = await profile({ overlap: .5 }, { stamps: true }), a = account(records, Array(10).fill(14));
    expect(a.account).toMatchObject({ frameMs: 14, coveredMs: 8.5, overlapMs: .5, unaccountedMs: 5.5 }); const look = a.modules.find(m => m.name === 'look')!; expect(look.span.p50).toBe(1); expect(look.aloneMs).toBe(.5);
  });
  it('drops stamps that are zero or run backwards, says how many, and gives such a frame no time', async () => {
    const { records } = await profile({ bad: k => k === 2 ? 'zero' : k === 5 ? 'backwards' : null }, { stamps: true }), a = account(records);
    expect(a.dropped).toBe(2); expect(records.map(frameGpuMs).filter(x => x === null)).toHaveLength(2); expect(a.modules[0]!.span.worst).toBe(8);
  });
  it('finds the step of coarse stamps', async () => { expect(account((await profile({ stepNs: 100000, overlap: .3 }, { stamps: true })).records).stampNs).toBeGreaterThanOrEqual(100000); });
  it('splits a pass of many kernels when asked, and only then', async () => {
    const { records, m } = await profile({}, { stamps: true, split: true }, 3); expect(account(records).passes.map(p => [p.name, p.span.p50])).toEqual([['dust-volume (ks_dense1)', 6], ['dust-volume (ks_prim)', 2], ['look (main)', 1]]); expect(m.sent[0]).toHaveLength(1);
  });
  it('leaves out the work of a pipeline and nothing else', async () => { const { m } = await profile({}, { drop: /^dust march/ }, 1); expect(m.sent).toEqual([[], [{ pipeline: 'look/main', n: 1 }]]); });
  it('counts work that comes now and then by its cause', async () => {
    const { records } = await profile({}, { stamps: true }, 10, i => ({ page: i % 5 === 2 })), a = account(records); expect(a.bursts).toEqual([{ cause: 'page build', count: 2, frames: 2, cpuMs: 0, gpuMs: 10, bytes: 0 }]); expect(a.timeline).toHaveLength(2);
  });
  it('sees compiles inside frames, memory by owner, and work between frames', async () => {
    const m = madeUpDevice({ cost }), tap = new Tap(m.device, { stamps: true, now: m.page }), before = tap.live; tap.begin(0); const e = engine(m.device); e.frame(); tap.end(); e.frame();
    const b = m.device.createTexture({ label: 'vt gas map', size: [4, 4], format: 'rgba16float', usage: 0 }); expect(tap.owners.get('gas')).toBe(128); b.destroy(); b.destroy(); expect(tap.owners.get('gas')).toBe(0); expect(tap.live - before).toBe(1000); // the tap's own buffers are not the engine's
    const r = await tap.finish(), a = account(r); expect(r[0]!.compiles.map(c => c.ms)).toEqual([5, 5, 5, 5]); expect(a.bursts.map(x => [x.cause, x.count, x.cpuMs])).toEqual([['shader compile', 4, 20], ['between frames', 2, 0]]);
  });
  it('works without stamps, and leaves the device as it was', async () => {
    const { records } = await profile({ stamps: false }, { stamps: true }, 2); expect(account(records).account).toBeNull(); expect(frameGpuMs(records[0]!)).toBeNull();
    const m = madeUpDevice(), held = { ...m.device } as any, tap = new Tap(m.device, {}), submit = m.device.queue.submit; tap.remove(); for (const k of Object.keys(held)) expect((m.device as any)[k], k).toBe(held[k]); expect(m.device.queue.submit).not.toBe(submit);
  });
  it('keeps a pass that the engine stamps itself out of its own stamps', async () => {
    const m = madeUpDevice(), tap = new Tap(m.device, { stamps: true }); tap.begin(0); const set = m.device.createQuerySet({ type: 'timestamp', count: 2 }), e = m.device.createCommandEncoder(); e.beginComputePass({ timestampWrites: { querySet: set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }).end(); m.device.queue.submit([e.finish()]);
    const [r] = await tap.finish(); expect(r!.unstamped).toBe(1); expect((set as any).at[1]).toBeGreaterThan(0n);
  });
  it('gives no time to a pass that was never sent', async () => { const m = madeUpDevice(), tap = new Tap(m.device, { stamps: true }); tap.begin(0); const e = m.device.createCommandEncoder(); e.beginComputePass().end(); expect((await tap.finish())[0]!.passes[0]!.ok).toBe(false); });
});
it('covers: union, overlap, gaps, and what ran alone', () => expect(cover([{ begin: 0, end: 4 }, { begin: 3, end: 6 }, { begin: 8, end: 9 }])).toEqual({ span: 9, covered: 7, overlap: 1, gap: 2, alone: [3, 2, 1] }));
it('names modules, and lets a kind name itself', () => {
  expect(belongs('dust march/ks_light').module).toBe('march'); expect(belongs('unnamed 12ab/main', 'raster-tiles').module).toBe('points'); expect(belongs('ocean: waves build')).toEqual({ module: 'ocean', burst: 'ocean build' }); expect(belongs('')).toEqual({ module: 'other', burst: null });
  expect(caller('Error\n    at Tap.own (x.js:1:1)\n    at GpuMemoryTracker.track (x.js:2:2)\n    at DustVolume.ensureBands (http://x/a.js:3:3)')).toBe('DustVolume.ensureBands');
});
