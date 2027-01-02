import { afterEach, expect, it, vi } from 'vitest';
import { WaterFinder } from '../../../../../src/engine/render/waters/surface/find.gpu';
import { SURFACE_HIT_FLOATS } from '../../../../../src/engine/render/picture/contract';
import { mockGpuDevice } from '../../../helpers/gpu';

afterEach(() => vi.unstubAllGlobals());

it('drops a probe between reads when the volume table changes', async () => {
  const { device, encoder } = mockGpuDevice();
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256 });
  Object.assign(encoder, { beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }) });
  const finder = await WaterFinder.open(device);
  const buffer = device.createBuffer({ size: 256, usage: GPUBufferUsage.STORAGE });
  const target = { width: 1, height: 1, strideFloats: SURFACE_HIT_FLOATS, buffer, markWritten() {} } satisfies import('../../../../../src/engine/render/picture/screen.gpu').GpuSurfaceHitTarget;
  const step = { target, encoder: device.createCommandEncoder(), volumes: { buffer, first: () => 0 } };
  expect(finder.encode(step, { views: buffer, triangles: 1, laced: false, rise: 1, waters: [{ frame: 0, revision: 1, view: 0, shored: false }], wetOf: () => ({ across: 1, looks: new Float32Array([1]) }) }).ok).toBe(true);
  const reading = finder.read([0, 0]);
  finder.forget();
  expect(await reading).toBeUndefined();
  expect(await finder.read([0, 0])).toBeUndefined();
  expect(encoder.copyBufferToBuffer).toHaveBeenCalledOnce();
  finder.destroy();
});
