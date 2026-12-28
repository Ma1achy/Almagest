import { succeeded } from '../../../../core/result';
import { computePipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { type Vector3, type VolAt } from './sky';
import { towardCode, FILL_BYTES, FILL_TILE, fillWords } from './fill';

export class TowardMaker {
  private constructor(private readonly d: GPUDevice, private readonly pipe: GPUComputePipeline) {}
  static async make(d: GPUDevice) {
    const result = await computePipeline(d, 'cloud toward the star', { label: 'cloud toward the star', layout: 'auto', compute: { module: d.createShaderModule({ label: 'cloud toward the star', code: towardCode() }), entryPoint: 'stars' } });
    return result.ok ? succeeded(new TowardMaker(d, result.value)) : result;
  }
  async fill(o: { eye: Vector3; star: Vector3; vols: readonly VolAt[] }, field: readonly GPUBuffer[], more: readonly GPUBuffer[], into: GPUBuffer, rest: () => Promise<void> = async () => {}): Promise<void> {
    const d = this.d; let first = 0;
    for (const vol of o.vols) {
      for (let level = vol.levels - 1; level >= 0; level--) for (let y = 0; y < vol.cells; y += FILL_TILE) for (let x = 0; x < vol.cells; x += FILL_TILE) {
        const u = d.createBuffer({ label: 'cloud toward the star', size: FILL_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(u, 0, fillWords({ ...o, vol, first, level, x, y }));
        const enc = d.createCommandEncoder({ label: 'cloud toward the star' }), pass = enc.beginComputePass({ label: 'cloud toward the star' }); pass.setPipeline(this.pipe);
        pass.setBindGroup(0, d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [...[...field, u, into].map((buffer, binding) => ({ binding, resource: { buffer } })), ...more.map((buffer, i) => ({ binding: 11 + i, resource: { buffer } }))] })); pass.dispatchWorkgroups(FILL_TILE / 8, FILL_TILE / 8); pass.end(); d.queue.submit([enc.finish()]); await rest(); u.destroy();
      }
      first += vol.cells * vol.cells * vol.levels;
    }
  }
}
