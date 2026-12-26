import { expect, it, vi } from 'vitest';
import { LOOKS, lookLevels } from '../../src/engine/camera/graph/looks';
import { LookPass, lookUniform } from '../../src/engine/gpu/look';

it('releases the pyramid when the film takes over and builds it for sun glare', () => {
  const destroy = vi.fn(), createTexture = vi.fn(({ size, mipLevelCount }: GPUTextureDescriptor) => ({
    width: Array.from(size as number[])[0], height: Array.from(size as number[])[1],
    mipLevelCount, destroy, createView: () => ({}),
  }));
  const device = {
    createTexture, createSampler: vi.fn(), createBuffer: vi.fn(), queue: { writeBuffer: vi.fn() },
    createBindGroup: vi.fn(), createShaderModule: vi.fn(), createComputePipeline: () => ({ getBindGroupLayout: vi.fn() }),
  } as unknown as GPUDevice;
  vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2 });
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 1, STORAGE_BINDING: 2 });
  try {
    const pass = new LookPass(device, () => ''), buffer = {} as GPUBuffer;
    const dispatchWorkgroups = vi.fn();
    const draw = () => {
      pass.bind(buffer, buffer, buffer);
      pass.encode({ beginComputePass: () => ({ dispatchWorkgroups, setPipeline: vi.fn(), setBindGroup: vi.fn(), end: vi.fn() }) } as unknown as GPUCommandEncoder);
    };
    const width = 1920, height = 1080;
    expect(pass.prepare(LOOKS.gallery, width, height)).toBe(true);
    pass.write(LOOKS.gallery, height, 1);
    draw();
    expect(dispatchWorkgroups).toHaveBeenCalledTimes(2 * lookLevels(height) - 1);
    dispatchWorkgroups.mockClear();
    expect(pass.prepare(LOOKS.world, width, height)).toBe(true);
    pass.write(LOOKS.world, height, 1);
    draw();
    expect(pass.active).toBe(false);
    expect(destroy).toHaveBeenCalledTimes(2);
    expect(dispatchWorkgroups).not.toHaveBeenCalled();
    expect(lookUniform(LOOKS.world, height, 1)[3]).toBe(3);
    const flat = { ...LOOKS.gallery, glare: 0, detail: 0 };
    expect(pass.prepare(flat, width, height)).toBe(false);
    expect(pass.prepare(flat, width, height, { share: 1, zone: 0 })).toBe(true);
    pass.write(flat, height, 1, undefined, undefined, { share: 1, zone: 0 });
    draw();
    expect(pass.active).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
