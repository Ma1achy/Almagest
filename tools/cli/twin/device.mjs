export function keepingDevice(vendor = 'twin') {
  const draws = [];
  const texture = (size = [1, 1], label = '') => ({ label, width: size[0], height: size[1], createView: () => ({}), destroy() {} });
  const buffer = ({ size, label, usage }) => {
    let data;
    return { label, size, usage, get data() { return data ??= new ArrayBuffer(size); }, destroy() {}, mapAsync: async () => {}, unmap() {}, getMappedRange() { return this.data; } };
  };
  function encoder() {
    const list = [];
    return {
      beginRenderPass(desc) {
        let pipe = '', rows = null;
        return {
          setViewport() {}, setScissorRect() {},
          setPipeline(p) { pipe = p.label; },
          setBindGroup(_, group) { rows = group?.entries?.at(-1)?.resource?.buffer?.label ?? null; },
          draw(vertices, instances = 1) { list.push({ pass: desc.label, pipeline: pipe, rows, vertices, instances }); },
          setVertexBuffer() {}, setIndexBuffer() {}, drawIndirect() {}, drawIndexed() {}, drawIndexedIndirect() {},
          end() {},
        };
      },
      beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, dispatchWorkgroupsIndirect() {}, end() {} }),
      copyBufferToBuffer(from, at, to, into, bytes) { new Uint8Array(to.data, into, bytes).set(new Uint8Array(from.data, at, bytes)); },
      copyTextureToTexture() {}, copyTextureToBuffer() {}, copyBufferToTexture() {}, clearBuffer() {}, resolveQuerySet() {},
      finish: () => list,
    };
  }
  const limits = { minUniformBufferOffsetAlignment: 256, minStorageBufferOffsetAlignment: 256, maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 };
  const features = new Set();
  const device = {
    lost: new Promise(() => {}), features, limits, addEventListener() {}, removeEventListener() {}, destroy() {},
    pushErrorScope() {}, popErrorScope: async () => null,
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createBindGroupLayout: d => d, createPipelineLayout: d => d,
    createComputePipelineAsync: async d => ({ label: d.label, getBindGroupLayout: () => ({}) }),
    createRenderPipelineAsync: async d => ({ label: d.label, getBindGroupLayout: () => ({}) }),
    createRenderPipeline: d => ({ label: d.label, getBindGroupLayout: () => ({}) }),
    createComputePipeline: d => ({ label: d.label, getBindGroupLayout: () => ({}) }),
    createBuffer: buffer, createBindGroup: d => d, createTexture: d => texture(d.size, d.label), createCommandEncoder: encoder,
    createSampler: () => ({}), createQuerySet: () => ({ destroy() {} }),
    queue: {
      submit(commands) { for (const list of commands) draws.push(...list ?? []); if (draws.length > 256) draws.splice(0, draws.length - 256); },
      writeBuffer(to, at, from, fromAt = 0, size) {
        const array = ArrayBuffer.isView(from), unit = array ? from.BYTES_PER_ELEMENT ?? 1 : 1;
        const bytes = size === undefined ? from.byteLength - fromAt * unit : size * unit;
        const source = new Uint8Array(array ? from.buffer : from, (array ? from.byteOffset : 0) + fromAt * unit, bytes);
        new Uint8Array(to.data, at, source.byteLength).set(source);
      },
      writeTexture() {}, onSubmittedWorkDone: async () => {},
    },
  };
  const gpu = {
    getPreferredCanvasFormat: () => 'bgra8unorm',
    requestAdapter: async () => ({ limits, features, info: { vendor, architecture: 'no chip' }, requestDevice: async () => device }),
  };
  return { gpu, device, draws, context: { configure() {}, unconfigure() {}, getCurrentTexture: () => texture() } };
}
