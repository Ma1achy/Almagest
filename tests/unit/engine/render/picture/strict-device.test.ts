import { afterEach, expect, it, vi } from 'vitest';
import { exposeCode, exposeUniformWords } from '../../../../../src/engine/render/picture/shader-code';
import { strictGpuDevice, STRICT_BUFFER_USAGE, STRICT_SHADER_STAGE } from './strict-device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('refuses auto-layout shared bind groups when an entry point reads fewer bindings', async () => {
  const { device } = strictGpuDevice();
  const module = device.createShaderModule({ label: 'Expose', code: exposeCode() });
  const clearPipe = await device.createComputePipelineAsync({
    label: 'meterClear', layout: 'auto', compute: { module, entryPoint: 'meterClear' },
  });
  const developPipe = await device.createComputePipelineAsync({
    label: 'developScreen', layout: 'auto', compute: { module, entryPoint: 'developScreen' },
  });
  const exposure = exposeUniformWords(4, 4, 'light', { gain: 1 });
  const u = device.createBuffer({ label: 'u', size: exposure.byteLength, usage: STRICT_BUFFER_USAGE.UNIFORM | STRICT_BUFFER_USAGE.COPY_DST });
  const r = device.createBuffer({ label: 'r', size: 64, usage: STRICT_BUFFER_USAGE.STORAGE });
  const m = device.createBuffer({ label: 'm', size: 260 * 4, usage: STRICT_BUFFER_USAGE.STORAGE });
  const s = device.createBuffer({ label: 's', size: 64, usage: STRICT_BUFFER_USAGE.STORAGE });
  const devGroup = device.createBindGroup({
    label: 'develop-group',
    layout: developPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: u } },
      { binding: 1, resource: { buffer: r } },
      { binding: 2, resource: { buffer: m } },
      { binding: 3, resource: { buffer: s } },
    ],
  });
  expect(() => device.createBindGroup({
    label: 'clear-too-many',
    layout: clearPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: u } },
      { binding: 2, resource: { buffer: m } },
    ],
  })).toThrow(/not declared in layout/);

  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(clearPipe);
  pass.setBindGroup(0, devGroup);
  expect(() => pass.dispatchWorkgroups(1)).toThrow(/incompatible with pipeline layout/);
});

it('refuses exceeding maxStorageBuffersPerShaderStage, wrong buffer usage, and out-of-bounds sizes', async () => {
  const { device } = strictGpuDevice();
  expect(() => device.createBindGroupLayout({
    label: 'too-many-storage',
    entries: Array.from({ length: 9 }, (_, binding) => ({
      binding,
      visibility: STRICT_SHADER_STAGE.COMPUTE,
      buffer: { type: 'read-only-storage' as const },
    })),
  })).toThrow(/maxStorageBuffersPerShaderStage/);

  const layout = device.createBindGroupLayout({
    label: 'one-uniform-one-storage',
    entries: [
      { binding: 0, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
    ],
  });
  const storageOnly = device.createBuffer({ label: 'storage', size: 64, usage: STRICT_BUFFER_USAGE.STORAGE });
  const uniformOnly = device.createBuffer({ label: 'uniform', size: 64, usage: STRICT_BUFFER_USAGE.UNIFORM });

  expect(() => device.createBindGroup({
    label: 'wrong-usage',
    layout,
    entries: [
      { binding: 0, resource: { buffer: storageOnly } },
      { binding: 1, resource: { buffer: storageOnly } },
    ],
  })).toThrow(/UNIFORM/);

  expect(() => device.createBindGroup({
    label: 'missing-binding',
    layout,
    entries: [{ binding: 0, resource: { buffer: uniformOnly } }],
  })).toThrow(/missing required binding 1/);

  expect(() => device.queue.writeBuffer(storageOnly, 0, new Uint32Array(4))).toThrow(/COPY_DST/);

  const dst = device.createBuffer({ label: 'small-dst', size: 16, usage: STRICT_BUFFER_USAGE.STORAGE | STRICT_BUFFER_USAGE.COPY_DST });
  expect(() => device.queue.writeBuffer(dst, 0, new Uint32Array(8))).toThrow(/exceeds buffer size/);

  const huge = device.createBuffer({ label: 'oversize-uniform', size: 128 * 1024, usage: STRICT_BUFFER_USAGE.UNIFORM });
  expect(() => device.createBindGroup({
    label: 'oversize-binding',
    layout,
    entries: [
      { binding: 0, resource: { buffer: huge } },
      { binding: 1, resource: { buffer: storageOnly } },
    ],
  })).toThrow(/maxUniformBufferBindingSize/);

  const badReadback = () => device.createBuffer({
    label: 'bad-map-read',
    size: 16,
    usage: STRICT_BUFFER_USAGE.MAP_READ | STRICT_BUFFER_USAGE.STORAGE,
  });
  expect(badReadback).toThrow(/MAP_READ/);
});

it('refuses shader binding type mismatches and undersized uniform buffers at dispatch', async () => {
  const { device } = strictGpuDevice();
  const module = device.createShaderModule({ label: 'Expose', code: exposeCode() });
  const wrongLayout = device.createBindGroupLayout({
    label: 'wrong-access',
    entries: [
      { binding: 0, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const badPipeLayout = device.createPipelineLayout({ label: 'bad', bindGroupLayouts: [wrongLayout] });
  await expect(device.createComputePipelineAsync({
    label: 'meterBins', layout: badPipeLayout, compute: { module, entryPoint: 'meterBins' },
  })).rejects.toThrow(/requires 'storage'/);

  const rightLayout = device.createBindGroupLayout({
    label: 'right',
    entries: [
      { binding: 0, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'storage' } },
      { binding: 3, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const rightPipeLayout = device.createPipelineLayout({ label: 'right', bindGroupLayouts: [rightLayout] });
  const pipe = await device.createComputePipelineAsync({
    label: 'developScreen', layout: rightPipeLayout, compute: { module, entryPoint: 'developScreen' },
  });
  const tinyUniform = device.createBuffer({ label: 'tiny-u', size: 16, usage: STRICT_BUFFER_USAGE.UNIFORM });
  const s = device.createBuffer({ label: 's', size: 64, usage: STRICT_BUFFER_USAGE.STORAGE });
  const group = device.createBindGroup({
    label: 'tiny-group',
    layout: rightLayout,
    entries: [
      { binding: 0, resource: { buffer: tinyUniform } },
      { binding: 1, resource: { buffer: s } },
      { binding: 2, resource: { buffer: s } },
      { binding: 3, resource: { buffer: s } },
    ],
  });
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(0, group);
  expect(() => pass.dispatchWorkgroups(1)).toThrow(/smaller than shader/);
});

it('refuses misaligned dynamic uniform offsets, out-of-range offsets, and oversized workgroup dispatches', async () => {
  const { device } = strictGpuDevice();
  const module = device.createShaderModule({ label: 'Expose', code: exposeCode() });
  const dynLayout = device.createBindGroupLayout({
    label: 'dyn-expose',
    entries: [
      { binding: 0, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
      { binding: 1, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'storage' } },
      { binding: 3, visibility: STRICT_SHADER_STAGE.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const pipeLayout = device.createPipelineLayout({ label: 'dyn', bindGroupLayouts: [dynLayout] });
  const pipe = await device.createComputePipelineAsync({
    label: 'developScreen', layout: pipeLayout, compute: { module, entryPoint: 'developScreen' },
  });
  const u = device.createBuffer({ label: 'dyn-u', size: 512, usage: STRICT_BUFFER_USAGE.UNIFORM });
  const s = device.createBuffer({ label: 's', size: 64, usage: STRICT_BUFFER_USAGE.STORAGE });
  const group = device.createBindGroup({
    label: 'dyn-group',
    layout: dynLayout,
    entries: [
      { binding: 0, resource: { buffer: u, size: 256 } },
      { binding: 1, resource: { buffer: s } },
      { binding: 2, resource: { buffer: s } },
      { binding: 3, resource: { buffer: s } },
    ],
  });
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  expect(() => pass.setBindGroup(0, group, [64])).toThrow(/aligned to 256/);
  expect(() => pass.setBindGroup(0, group, [512])).toThrow(/exceeds buffer/);
  pass.setBindGroup(0, group, [256]);
  expect(() => pass.dispatchWorkgroups(70_000, 1, 1)).toThrow(/maxComputeWorkgroupsPerDimension/);
});
