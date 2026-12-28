import { recording } from '../recording';
import { expect, it } from 'vitest';
import { GpuMemoryTracker } from '../../../../../../src/engine/render/gpu/memory/tracker.gpu';
import { textureBytes } from '../../../../../../src/engine/render/gpu/memory/size';

it('sizes textures with mips, layers, volumes and samples', () => {
  expect(textureBytes({size: [16, 8], format: 'rgba16float', usage: 0})).toBe(16 * 8 * 8);
  expect(textureBytes({size: {width: 4, height: 4, depthOrArrayLayers: 3}, format: 'r32float', usage: 0})).toBe(4 * 4 * 3 * 4);
  expect(textureBytes({size: [4, 4, 4], dimension: '3d', mipLevelCount: 2, format: 'r8unorm', usage: 0})).toBe(64 + 8);
  expect(textureBytes({size: [4, 4], sampleCount: 4, format: 'bgra8unorm', usage: 0})).toBe(4 * 4 * 4 * 4);
});

it('tracks live and peak bytes through destroy', () => {
  const device = recording<GPUDevice>({
    createBuffer: (desc: GPUBufferDescriptor) => ({size: desc.size, destroy() {}}),
    createTexture: () => ({destroy() {}}),
  });
  const memory = new GpuMemoryTracker(device);
  const a = device.createBuffer({size: 1000, usage: 0});
  const b = device.createBuffer({size: 500, usage: 0});
  device.createTexture({size: [10, 10], format: 'rgba8unorm', usage: 0});
  expect(memory.snapshot()).toEqual({liveBytes: 1900, peakBytes: 1900, buffers: 2, textures: 1});
  a.destroy();
  a.destroy();
  expect(memory.liveBytes).toBe(900);
  memory.resetPeak();
  expect(memory.peakBytes).toBe(900);
  b.destroy();
  expect(memory.snapshot()).toEqual({liveBytes: 400, peakBytes: 900, buffers: 0, textures: 1});
});

it('leaves a device with read-only create calls untouched', () => {
  const create = () => ({destroy() {}});
  const device = {} as GPUDevice;
  Object.defineProperty(device, 'createBuffer', {value: create});
  Object.defineProperty(device, 'createTexture', {value: create});
  const memory = new GpuMemoryTracker(device);
  expect(memory.active).toBe(false);
  expect(device.createBuffer).toBe(create);
  device.createBuffer({size: 8, usage: 0});
  expect(memory.liveBytes).toBe(0);
});
