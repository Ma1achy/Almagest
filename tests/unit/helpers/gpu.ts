import { vi } from 'vitest';
import { broken } from '../../../src/core/result';

type Recorded = HTMLCanvasElement | GPUDevice | GPUCommandEncoder | GPUTextureView | GPUQueue | GPUAdapter | GPUBuffer;
type Members<T> = {
  [K in keyof T]?: T[K] extends (...args: never[]) => unknown
    ? (...args: never[]) => unknown
    : T[K] extends object ? Members<T[K]> : T[K];
};

export function recording<T extends Recorded>(members: Members<T>): T {
  return new Proxy(members, {
    get(target, key, receiver) {
      if (!Reflect.has(target, key)) broken(`Record the graphics member '${String(key)}' before using it`);
      return Reflect.get(target, key, receiver);
    },
  }) as T;
}

export function mockGpuDevice(timestamps = false) {
  const draw = vi.fn(), submit = vi.fn(), write = vi.fn();
  const compute = (d: GPUComputePipelineDescriptor) => ({ label: d.label, getBindGroupLayout: () => ({}) });
  const pipeline = vi.fn(async (_: GPURenderPipelineDescriptor) => ({ getBindGroupLayout: () => ({}) }));
  const pass = { setPipeline: vi.fn(), setBindGroup: vi.fn(), draw, end: vi.fn() };
  const encoder = { beginRenderPass: vi.fn(() => pass), finish: vi.fn(), resolveQuerySet: vi.fn(), copyBufferToBuffer: vi.fn(), copyTextureToTexture: vi.fn() };
  const texture = { createView: () => ({}), destroy: vi.fn() };
  const context = { configure: vi.fn(), unconfigure: vi.fn(), getCurrentTexture: () => texture };
  const canvas = { width: 0, height: 0, getContext: (kind: string) => kind === 'webgpu' ? context : null } as unknown as HTMLCanvasElement;
  const features = new Set(timestamps ? ['timestamp-query'] : []);
  const limits = { maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 };
  const buffers = vi.fn(({ size, label }: GPUBufferDescriptor) => ({
    size, label, destroy: vi.fn(), mapAsync: async () => {},
    unmap: vi.fn(), getMappedRange: () => new BigUint64Array([2000000n, 3250000n]).buffer,
  }));
  const device = {
    lost: new Promise(() => {}), features, limits, addEventListener: vi.fn(), destroy: vi.fn(),
    pushErrorScope: vi.fn(), popErrorScope: async () => null,
    createShaderModule: vi.fn(() => ({ getCompilationInfo: async () => ({ messages: [] }) })), createRenderPipelineAsync: pipeline, createBuffer: buffers,
    createComputePipeline: compute, createComputePipelineAsync: async (d: GPUComputePipelineDescriptor) => compute(d),
    createBindGroupLayout: (d: GPUBindGroupLayoutDescriptor) => d, createPipelineLayout: (d: GPUPipelineLayoutDescriptor) => d,
    createBindGroup: vi.fn(), createSampler: vi.fn(), createTexture: ({ size }: { size: number[] }) => ({ ...texture, width: size[0], height: size[1] }),
    createCommandEncoder: () => encoder, createQuerySet: () => ({ destroy: vi.fn() }),
    queue: { submit, writeBuffer: write, onSubmittedWorkDone: async () => {} },
  };
  const requestAdapter = vi.fn(async () => ({ limits, features, requestDevice: async () => device }));
  vi.stubGlobal('navigator', { gpu: { requestAdapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 32 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2 });
  vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  return { canvas, device: device as unknown as GPUDevice, submit, write, draw, pipeline, buffers, encoder, requestAdapter };
}
