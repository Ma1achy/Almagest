import { expect, it, vi } from 'vitest';
import { computePipeline } from '../../src/photometric/gpu/pipelines';
import { TelescopePass, warmLater } from '../../src/photometric/gpu/telescope';
import { TELESCOPE_PRESETS } from '../../src/photometric/observe/telescope';

Object.assign(globalThis, { GPUBufferUsage: { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, UNIFORM: 64 }, GPUTextureUsage: {}, GPUShaderStage: { COMPUTE: 4 } });
const turn = () => new Promise(r => setTimeout(r, 0));
/** Makes pipelines only when told to. */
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

it('a telescope compiles nothing when it is made or changes its size; a frame waits for what its plan needs, beside the long ones', async () => {
  const { device, open, now } = slow(), long = [0, 1, 2].map(i => computePipeline(device, `march${i}`, { layout: 'auto', compute: { module: {} as never, entryPoint: `march${i}` } }));
  const { camera, survey } = TELESCOPE_PRESETS.hst, grid = { camera: { ...camera, presetId: 'ideal_space' as const, virtualCamera: true, apertureDiameterM: 24 }, survey };
  const first = new TelescopePass(device, 64, 64); let called = 0; first.onPlan = () => { called++; }; first.prepare(grid, undefined, false, true); await turn(); expect(now).toEqual([]);
  expect(first.hold()).toBe(true); expect(first.hold()).toBe(true); await turn(); expect(open.map(o => o.name)).toEqual(['march0{}', 'march1{}', 'pinhole{}']);
  open[2]!.done(); await turn(); expect([called, first.hold(), now.length]).toEqual([1, false, 0]);
  const other = new TelescopePass(device, 128, 96); other.prepare(grid, undefined, false, true); expect(other.hold()).toBe(false);
  for (const o of open.slice(0, 2)) o.done(); await turn(); open.at(-1)!.done(); await Promise.all(long);
});

it('makes the parts of real telescopes one after another, each override value from a module of its own', async () => {
  const { device, open } = slow(); let over = false; void warmLater(device).then(() => { over = true; });
  for (let i = 0; i < 40 && !over; i++) { await turn(); expect(open.length).toBeLessThanOrEqual(i + 1); open[i]?.done(); }
  await turn(); expect(over).toBe(true); expect(open.map(o => o.name)).toContain('near2Meter{"REACH":3}'); expect(vi.mocked(device.createShaderModule).mock.calls.length).toBeGreaterThanOrEqual(5);
});
