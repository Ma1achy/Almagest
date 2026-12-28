import { vi } from 'vitest';
import type { BareAnswer, BareRequest } from '../../../src/engine/render/frame/choice';

export function simulated(timestamps = false) {
  const draw = vi.fn(), submit = vi.fn(), write = vi.fn(), pipeline = vi.fn(async (_: GPURenderPipelineDescriptor) => ({ getBindGroupLayout: () => ({}) }));
  const pass = { setPipeline: vi.fn(), setBindGroup: vi.fn(), draw, end: vi.fn() };
  const encoder = { beginRenderPass: vi.fn(() => pass), finish: vi.fn(), resolveQuerySet: vi.fn(), copyBufferToBuffer: vi.fn(), copyTextureToTexture: vi.fn() };
  const texture = { createView: () => ({}), destroy: vi.fn() };
  const context = { configure: vi.fn(), unconfigure: vi.fn(), getCurrentTexture: () => texture };
  const canvas = { width: 0, height: 0, getContext: (kind: string) => kind === 'webgpu' ? context : null } as unknown as HTMLCanvasElement;
  const features = new Set(timestamps ? ['timestamp-query'] : []);
  const limits = { maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 };
  const buffers = vi.fn(({ size, label }: GPUBufferDescriptor) => ({ size, label, destroy: vi.fn(), mapAsync: async () => {},
    unmap: vi.fn(), getMappedRange: () => new BigUint64Array([2000000n, 3250000n]).buffer }));
  const device = {
    lost: new Promise(() => {}), features, limits, addEventListener: vi.fn(), destroy: vi.fn(),
    pushErrorScope: vi.fn(), popErrorScope: async () => null,
    createShaderModule: vi.fn(), createRenderPipelineAsync: pipeline, createBuffer: buffers,
    createBindGroup: vi.fn(), createTexture: ({ size }: { size: number[] }) => ({ ...texture, width: size[0], height: size[1] }), createCommandEncoder: () => encoder, createQuerySet: () => ({ destroy: vi.fn() }),
    queue: { submit, writeBuffer: write, onSubmittedWorkDone: async () => {} },
  };
  const requestAdapter = vi.fn(async () => ({ limits, features, requestDevice: async () => device }));
  vi.stubGlobal('navigator', { gpu: { requestAdapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  const sent: BareRequest[] = [];
  class TestWorker {
    onmessage!: (event: { data: BareAnswer }) => void;
    postMessage(message: BareRequest) { sent.push(structuredClone(message)); }
    terminate = vi.fn();
    constructor() { worker = this; }
  }
  let worker: TestWorker;
  vi.stubGlobal('Worker', TestWorker);
  const deliver = (data: BareAnswer) => worker.onmessage({ data });
  return { canvas, device: device as unknown as GPUDevice, submit, write, draw, pipeline, buffers, encoder, sent, deliver, requestAdapter };
}
