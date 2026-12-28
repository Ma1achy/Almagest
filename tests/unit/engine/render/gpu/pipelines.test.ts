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
