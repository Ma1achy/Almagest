import { expect, it, vi } from 'vitest';
import { computePipeline } from '../../../../src/engine/gpu/pipelines.gpu';

const turn = () => new Promise(r => setTimeout(r, 0));
function slow() {
  const open: { name: string; done: () => void }[] = [], now: string[] = [];
  const any = () => ({ destroy() {} }), of = (d: GPUComputePipelineDescriptor) => `${d.compute.entryPoint}${JSON.stringify(d.compute.constants ?? {})}`;
  const device = { limits: { maxStorageBufferBindingSize: 1 << 27, maxBufferSize: 1 << 28, minUniformBufferOffsetAlignment: 256 }, queue: { writeBuffer() {} }, createBuffer: any, createTexture: any, createBindGroupLayout: any, createPipelineLayout: any, createShaderModule: vi.fn(any), createBindGroup: any,
    createComputePipeline: (d: GPUComputePipelineDescriptor) => { now.push(of(d)); return of(d); }, createComputePipelineAsync: (d: GPUComputePipelineDescriptor) => new Promise(r => open.push({ name: of(d), done: () => r(of(d) as never) })) } as unknown as GPUDevice;
  return { device, open, now };
}

it('makes two at a time, in the order asked, and names one that fails', async () => {
  const { device, open } = slow(), all = Array.from({ length: 5 }, (_, i) => computePipeline(device, `p${i}`, { layout: 'auto', compute: { module: {} as never, entryPoint: `e${i}` } }));
  await turn(); expect(open.map(o => o.name)).toEqual(['e0{}', 'e1{}']);
  open[0]!.done(); await turn(); expect(open).toHaveLength(3); for (let i = 1; i < 5; i++) { open[i]!.done(); await turn(); } expect(await Promise.all(all)).toHaveLength(5);
  const bad = { createComputePipelineAsync: () => Promise.reject(Error('no such binding')) } as unknown as GPUDevice;
  for (let i = 0; i < 3; i++) await expect(computePipeline(bad, 'sortTilesPipe', {} as never)).rejects.toThrow('Pipeline sortTilesPipe failed: no such binding');
});
