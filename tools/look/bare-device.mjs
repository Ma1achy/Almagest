// A graphics device that draws nothing and keeps everything: the bytes of each buffer as they were written, and each draw in the order it was asked for.
export function keepingDevice() {
  const draws = [];
  const texture = (size = [1, 1], label = '') => ({ label, width: size[0], height: size[1], createView: () => ({}), destroy() {} });
  const buffer = ({ size, label, usage }) => {
    const data = new ArrayBuffer(size);
    return { label, size, usage, data, destroy() {}, mapAsync: async () => {}, unmap() {}, getMappedRange: () => data };
  };
  function encoder() {
    const list = [];
    return {
      beginRenderPass(desc) {
        let pipe = '', rows = null;
        return {
          setPipeline(p) { pipe = p.label; },
          setBindGroup(_, group) { rows = group?.entries?.at(-1)?.resource?.buffer?.label ?? null; },
          draw(vertices, instances = 1) { list.push({ pass: desc.label, pipeline: pipe, rows, vertices, instances }); },
          end() {},
        };
      },
      beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }),
      copyBufferToBuffer(from, at, to, into, bytes) { new Uint8Array(to.data, into, bytes).set(new Uint8Array(from.data, at, bytes)); },
      copyTextureToTexture() {}, copyTextureToBuffer() {}, resolveQuerySet() {},
      finish: () => list,
    };
  }
  const limits = { maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 };
  const features = new Set();
  const device = {
    lost: new Promise(() => {}), features, limits, addEventListener() {}, removeEventListener() {}, destroy() {},
    pushErrorScope() {}, popErrorScope: async () => null,
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createRenderPipelineAsync: async d => ({ label: d.label, getBindGroupLayout: () => ({}) }),
    createRenderPipeline: d => ({ label: d.label, getBindGroupLayout: () => ({}) }),
    createBuffer: buffer, createBindGroup: d => d, createTexture: d => texture(d.size, d.label), createCommandEncoder: encoder,
    createSampler: () => ({}), createQuerySet: () => ({ destroy() {} }),
    queue: {
      submit(commands) { for (const list of commands) draws.push(...list ?? []); if (draws.length > 256) draws.splice(0, draws.length - 256); },
      writeBuffer(to, at, from, fromAt = 0, size) {
        const array = ArrayBuffer.isView(from), unit = array ? from.BYTES_PER_ELEMENT ?? 1 : 1;
        const source = new Uint8Array(array ? from.buffer : from, (array ? from.byteOffset : 0) + fromAt * unit, size === undefined ? undefined : size * unit);
        new Uint8Array(to.data, at, source.byteLength).set(source);
      },
      writeTexture() {}, onSubmittedWorkDone: async () => {},
    },
  };
  const gpu = {
    getPreferredCanvasFormat: () => 'bgra8unorm',
    requestAdapter: async () => ({ limits, features, info: { vendor: 'twin', architecture: 'no chip' }, requestDevice: async () => device }),
  };
  return { gpu, device, draws, context: { configure() {}, unconfigure() {}, getCurrentTexture: () => texture() } };
}
