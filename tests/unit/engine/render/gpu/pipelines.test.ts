import { recording } from './recording';
import { expect, it, vi } from 'vitest';
import { compiled, computePipeline, renderPipeline } from '../../../../../src/engine/render/gpu/pipelines.gpu';

const turn = () => new Promise(r => setTimeout(r, 0));
function slow() {
  const open: { name: string; done: () => void }[] = [], now: string[] = [];
  const any = () => ({ destroy() {} }), of = (d: GPUComputePipelineDescriptor) => `${d.compute.entryPoint}${JSON.stringify(d.compute.constants ?? {})}`;
  const device = recording<GPUDevice>({ limits: {
    maxStorageBufferBindingSize: 1 << 27,
    maxBufferSize: 1 << 28,
    minUniformBufferOffsetAlignment: 256 }, queue: { writeBuffer() {} }, createBuffer: any, createTexture: any,
      createBindGroupLayout: any, createPipelineLayout: any, createShaderModule: vi.fn(any), createBindGroup: any,
    createComputePipeline: (d: GPUComputePipelineDescriptor) => {
      now.push(of(d));
      return of(d);
    }, createComputePipelineAsync: (d: GPUComputePipelineDescriptor) => new Promise(r => open.push({ name: of(d), done: () => r(of(d) as never) })) });
  return { device, open, now };
}

it('makes two at a time, in the order asked, and names one that fails', async () => {
  const { device, open } = slow(), all = Array.from({ length: 5 }, (_, i) => computePipeline(device, `p${i}`, { layout: 'auto', compute: { module: {} as never, entryPoint: `e${i}` } }));
  await turn(); expect(open.map(o => o.name)).toEqual(['e0{}', 'e1{}']);
  open[0]!.done();
  await turn();
  expect(open).toHaveLength(3);
  for (let i = 1; i < 5; i++) { open[i]!.done();
  await turn(); }
  expect(await Promise.all(all)).toHaveLength(5);
  const bad = recording<GPUDevice>({ createComputePipelineAsync: () => Promise.reject(Error('no such binding')) });
  for (let i = 0; i < 3; i++) await expect(computePipeline(bad, 'sortTilesPipe', {} as never)).resolves.toMatchObject({
    ok: false,
    error: { kind: "pipeline", label: "sortTilesPipe", message: "Pipeline sortTilesPipe failed: no such binding" } });
});

it('passes a render refusal through a group and frees its slot', async () => {
  const cause = Error('missing fragment');
  const good = {} as GPURenderPipeline;
  const device = recording<GPUDevice>({ createRenderPipelineAsync: vi.fn().mockRejectedValueOnce(cause).mockResolvedValue(good) });
  const build = (label: string) => renderPipeline(device, label, {} as never);
  expect(await compiled([build('one'), build('two'), build('three')])).toEqual({
    ok: false, error: { kind: 'pipeline', label: 'one', cause, message: 'Pipeline one failed: missing fragment' },
  });
  expect(await build('four')).toEqual({ ok: true, value: good });
});

it('lets those behind go on when two long ones stand first, and never gives one place away twice', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
    const expiry = new AbortController();
    setTimeout(() => { expiry.abort(); }, ms);
    return expiry.signal;
  });
  try {
    const { device, open } = slow(), ask = (i: number) => computePipeline(device, `p${i}`, { layout: 'auto', compute: { module: {} as never, entryPoint: `e${i}` } });
    const all = Array.from({ length: 7 }, (_, i) => ask(i));
    await vi.advanceTimersByTimeAsync(499);
    expect(open).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(open.map(o => o.name)).toEqual(['e0{}', 'e1{}', 'e2{}', 'e3{}']);
    open[0]!.done(); open[1]!.done();
    await vi.advanceTimersByTimeAsync(0);
    expect(open, 'the two had given up their places already').toHaveLength(4);
    open[2]!.done();
    await vi.advanceTimersByTimeAsync(0);
    expect(open).toHaveLength(5);
    for (let i = 3; i < 7; i++) { open[i]!.done(); await vi.advanceTimersByTimeAsync(0); }
    expect(await Promise.all(all)).toHaveLength(7);
    await vi.advanceTimersByTimeAsync(500);
    expect(open, 'a place that was given back is not given up once more').toHaveLength(7);
  } finally { timeout.mockRestore(); vi.useRealTimers(); }
});
