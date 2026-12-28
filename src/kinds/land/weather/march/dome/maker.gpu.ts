import { attemptAsync, succeeded } from '../../../../../core/result';
import { compiled, computePipeline } from '../../../../../engine/render/gpu/pipelines.gpu';
import { blurCode, DOME, DOME_BYTES, DOME_LEVELS, domeCode, domeWords } from './index';
import { DOME_TILE, domeTiles } from './tiles';

export class DomeMaker {
  private constructor(private readonly d: GPUDevice, private readonly over: GPUComputePipeline, private readonly blur: GPUComputePipeline) {}
  static async make(d: GPUDevice) {
    const pipe = (label: string, code: string, entryPoint: string) => computePipeline(d, label, { label, layout: 'auto', compute: { module: d.createShaderModule({ label, code }), entryPoint } });
    const result = await compiled([pipe('sky dome', domeCode(), 'over'), pipe('sky dome blur', blurCode(), 'blur')]);
    return result.ok ? succeeded(new DomeMaker(d, ...result.value)) : result;
  }
  async draw(field: readonly GPUBindGroupEntry[], shares: readonly (readonly number[])[], altKm: number, rest: () => Promise<void>) {
    const d = this.d, T = GPUTextureUsage, out = d.createTexture({ label: 'sky dome', format: 'rgba16float', size: [...DOME], mipLevelCount: DOME_LEVELS, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC }), level = (baseMipLevel: number) => out.createView({ baseMipLevel, mipLevelCount: 1 });
    const u = d.createBuffer({ label: 'sky dome', size: DOME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const run = (p: GPUComputePipeline, label: string, entries: GPUBindGroupEntry[], x: number, y: number) => { const enc = d.createCommandEncoder({ label }), pass = enc.beginComputePass({ label }); pass.setPipeline(p); pass.setBindGroup(0, d.createBindGroup({ label, layout: p.getBindGroupLayout(0), entries })); pass.dispatchWorkgroups(x, y); pass.end(); d.queue.submit([enc.finish()]); };
    const made = await attemptAsync(async () => {
      for (const [x, y] of domeTiles()) { d.queue.writeBuffer(u, 0, domeWords({ shares, altKm, x, y })); run(this.over, 'sky dome', [...field, { binding: 7, resource: { buffer: u } }, { binding: 8, resource: level(0) }], DOME_TILE / 4, DOME_TILE / 4); await rest(); }
      for (let l = 1; l < DOME_LEVELS; l++) run(this.blur, 'sky dome blur', [{ binding: 0, resource: level(l - 1) }, { binding: 1, resource: level(l) }], Math.ceil((DOME[0] >> l) / 8), Math.ceil((DOME[1] >> l) / 8));
      return out;
    }, cause => ({ kind: 'dome' as const, cause }));
    u.destroy();
    if (!made.ok) out.destroy();
    return made;
  }
}
