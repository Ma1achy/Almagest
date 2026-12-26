import layerDistance from '../shaders/layer-distance.wgsl?raw';

const pipelines = new WeakMap<GPUDevice, Promise<GPUComputePipeline>>();
/** The layer's distances, row by row. They go through a pass, so that the layer itself needs no use beyond its own. */
export async function distancesKm(device: GPUDevice, texture: GPUTexture): Promise<Float32Array<ArrayBuffer>> {
  let made = pipelines.get(device);
  if (!made) {
    const module = device.createShaderModule({ label: 'layer distances', code: layerDistance });
    made = device.createComputePipelineAsync({ label: 'layer distances', layout: 'auto', compute: { module, entryPoint: 'copy_distances' } });
    pipelines.set(device, made);
  }
  const pipeline = await made, { width, height } = texture, size = width * height * Float32Array.BYTES_PER_ELEMENT;
  const copied = device.createBuffer({ label: 'layer distances', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ label: 'layer distances, read', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  try {
    const commands = device.createCommandEncoder({ label: 'layer distances' }), pass = commands.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: texture.createView() }, { binding: 1, resource: { buffer: copied } }] }));
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
    pass.end();
    commands.copyBufferToBuffer(copied, 0, read, 0, size);
    device.queue.submit([commands.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return new Float32Array(read.getMappedRange().slice(0));
  } finally { copied.destroy(); read.destroy(); }
}
