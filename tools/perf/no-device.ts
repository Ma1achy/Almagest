/** A graphics device and a canvas that take every call and do nothing, for measuring the processor's share of a frame. Makes as little itself as it can. */
export function nothing() {
  const none = () => {}, pass = { setPipeline: none, setBindGroup: none, draw: none, end: none, setViewport: none, setScissorRect: none, drawIndirect: none, setVertexBuffer: none };
  const view = {}, texture = { createView: () => view, destroy: none };
  const encoder = { beginRenderPass: () => pass, finish: () => view, resolveQuerySet: none, copyBufferToBuffer: none, copyTextureToTexture: none };
  const pipeline = { getBindGroupLayout: () => view }, done = Promise.resolve();
  const buffer = ({ size, label }: { size: number; label?: string }) => ({ size, label, destroy: none, mapAsync: () => done, unmap: none, getMappedRange: () => new ArrayBuffer(size) });
  const device = {
    lost: new Promise(none), features: new Set<string>(), limits: { maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 },
    addEventListener: none, destroy: none, pushErrorScope: none, popErrorScope: () => Promise.resolve(null),
    createShaderModule: () => view, createRenderPipelineAsync: () => Promise.resolve(pipeline), createRenderPipeline: () => pipeline, createBuffer: buffer, createBindGroup: () => view,
    createTexture: ({ size }: { size: number[] }) => ({ createView: () => view, destroy: none, width: size[0], height: size[1] }), createCommandEncoder: () => encoder, createSampler: () => view,
    createQuerySet: () => ({ destroy: none }), queue: { submit: none, writeBuffer: none, writeTexture: none, onSubmittedWorkDone: () => done },
  };
  const context = { configure: none, unconfigure: none, getCurrentTexture: () => texture };
  const canvas = { width: 0, height: 0, getContext: () => context };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hardwareConcurrency: 8, gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } } });
  Object.assign(globalThis, { GPUBufferUsage: { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 32, VERTEX: 64, INDIRECT: 128, INDEX: 256, MAP_WRITE: 512 },
    GPUTextureUsage: { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8, STORAGE_BINDING: 16 }, GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }, GPUMapMode: { READ: 1, WRITE: 2 } });
  return { canvas: canvas as unknown as HTMLCanvasElement, device: device as unknown as GPUDevice };
}
