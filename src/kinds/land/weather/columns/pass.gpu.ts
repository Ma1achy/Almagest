import { succeeded } from '../../../../core/result';
// source: cloud/planet-clouds-4 (column.wgsl)
import { computePipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { COLUMN, CYCLONE_WORDS, TILE, columnCode, type PageAt, pageWords, parted, tileWords } from './pages';

export class ColumnPass {
  private constructor(private readonly device: GPUDevice, private readonly pipe: GPUComputePipeline) {}
  static async make(device: GPUDevice) {
    const result = await computePipeline(device, 'cloud columns', { label: 'cloud columns', layout: 'auto', compute: { module: device.createShaderModule({ label: 'cloud columns', code: columnCode() }), entryPoint: 'tiles' } });
    return result.ok ? succeeded(new ColumnPass(device, result.value)) : result;
  }
  async tile(p: PageAt, x: number, y: number, inputs: Float32Array, cyclones = new Float32Array(CYCLONE_WORDS)): Promise<Float32Array<ArrayBuffer>> {
    const d = this.device, U = GPUBufferUsage, own: GPUBuffer[] = [], put = (data: ArrayBuffer | Float32Array<ArrayBuffer>, usage: number) => { const b = d.createBuffer({ label: 'cloud columns', size: data.byteLength, usage: usage | U.COPY_DST }); d.queue.writeBuffer(b, 0, data); own.push(b); return b; };
    const { fine, land } = parted(inputs), size = TILE * TILE * COLUMN * 4, out = d.createBuffer({ label: 'cloud columns', size, usage: U.STORAGE | U.COPY_SRC }), back = d.createBuffer({ label: 'cloud columns back', size, usage: U.COPY_DST | U.MAP_READ }); own.push(out, back);
    const buffers: [number, GPUBuffer][] = [[0, put(pageWords(p), U.UNIFORM)], [1, put(fine, U.STORAGE)], [2, put(land, U.STORAGE)], [3, out], [6, put(tileWords(x, y, TILE), U.UNIFORM)], [7, put(cyclones, U.STORAGE)]];
    const bind = d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: buffers.map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
    const enc = d.createCommandEncoder({ label: 'cloud columns' }), run = enc.beginComputePass({ label: 'cloud columns' }); run.setPipeline(this.pipe); run.setBindGroup(0, bind); run.dispatchWorkgroups(TILE / 8, TILE / 8); run.end(); enc.copyBufferToBuffer(out, 0, back, 0, size); d.queue.submit([enc.finish()]);
    try { await back.mapAsync(GPUMapMode.READ); return new Float32Array(back.getMappedRange().slice(0)); } finally { for (const b of own) b.destroy(); }
  }
}
