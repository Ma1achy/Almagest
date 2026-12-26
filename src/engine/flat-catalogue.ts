// source: flight bench, six million catalogue marks took up to 25 ms in one pass at quarter size
const MARKS_PER_PASS = 500_000;

interface Batch { buffer: GPUBuffer; group?: GPUBindGroup; count: number }

export class FlatCatalogue {
  private readonly passes: Batch[][] = [];
  private camera?: GPUBuffer;
  private loaded = 0;
  count = 0;

  constructor(private readonly device: GPUDevice) {}

  get bytes() { return this.passes.flat().reduce((sum, batch) => sum + batch.buffer.size, 0); }
  get passCount() { return Math.ceil(this.count / MARKS_PER_PASS); }

  add(words: Uint32Array<ArrayBuffer>, stride: number) {
    const bytes = stride * Uint32Array.BYTES_PER_ELEMENT;
    const limit = Math.floor(this.device.limits.maxStorageBufferBindingSize / bytes);
    if (!limit || words.length % stride) throw RangeError('Supply whole catalogue marks that fit the device');
    for (let start = 0; start < words.length;) {
      const pass = Math.floor(this.loaded / MARKS_PER_PASS);
      const room = MARKS_PER_PASS - this.loaded % MARKS_PER_PASS;
      const part = words.subarray(start, start + Math.min(room, limit) * stride);
      const buffer = this.device.createBuffer({ label: 'Catalogue marks', size: part.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(buffer, 0, part);
      const count = part.length / stride;
      (this.passes[pass] ??= []).push({ buffer, count });
      this.loaded += count;
      start += part.length;
    }
  }

  draw(pass: GPURenderPassEncoder, pipe: GPURenderPipeline, camera: GPUBuffer, index: number) {
    if (this.count > this.loaded) throw Error('Wait for the requested catalogue marks');
    if (camera !== this.camera) {
      for (const batches of this.passes) for (const batch of batches) batch.group = undefined;
      this.camera = camera;
    }
    let left = this.count - index * MARKS_PER_PASS;
    pass.setPipeline(pipe);
    for (const batch of this.passes[index]!) {
      if (!left) break;
      batch.group ??= this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: camera } }, { binding: 2, resource: { buffer: batch.buffer } },
      ] });
      pass.setBindGroup(0, batch.group);
      const n = Math.min(batch.count, left);
      pass.draw(4, n);
      left -= n;
    }
  }

  destroy() {
    for (const batches of this.passes) for (const batch of batches) batch.buffer.destroy();
    this.passes.length = this.loaded = this.count = 0;
    this.camera = undefined;
  }
}
