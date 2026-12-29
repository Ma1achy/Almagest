/** Draws the sky's dome (dome.wgsl) and its blur levels on the chip, a small tile at a time. */
import { computePipeline } from '../../photometric/gpu/pipelines';
import { blurCode, DOME, DOME_BYTES, DOME_LEVELS, domeCode, domeWords } from './dome';

/** Texels across a tile: low rays through a whole sky of cloud are the longest there are. */
export const DOME_TILE = 16;
/** Tiles in the order they are drawn: rows from the horizon up. */
export const domeTiles = (): [number, number][] => { const o: [number, number][] = []; for (let y = 0; y < DOME[1]; y += DOME_TILE) for (let x = 0; x < DOME[0]; x += DOME_TILE) o.push([x, y]); return o; };
export class DomeMaker {
  private constructor(private readonly d: GPUDevice, private readonly over: GPUComputePipeline, private readonly blur: GPUComputePipeline) {}
  static async make(d: GPUDevice, grown = false): Promise<DomeMaker> {
    const pipe = (label: string, code: string, entryPoint: string) => computePipeline(d, label, { label, layout: 'auto', compute: { module: d.createShaderModule({ label, code }), entryPoint } });
    return new DomeMaker(d, ...await Promise.all([pipe('sky dome', domeCode(grown), 'over'), pipe('sky dome blur', blurCode(), 'blur')]));
  }
  /** `field`: entries of march.wgsl and field.wgsl (bindings 0 to 6 and 11 to 13). `rest` is waited for after every tile. */
  async draw(field: readonly GPUBindGroupEntry[], shares: readonly (readonly number[])[], altKm: number, rest: () => Promise<void>): Promise<GPUTexture> {
    const d = this.d, T = GPUTextureUsage, out = d.createTexture({ label: 'sky dome', format: 'rgba16float', size: [...DOME], mipLevelCount: DOME_LEVELS, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC }), level = (baseMipLevel: number) => out.createView({ baseMipLevel, mipLevelCount: 1 });
    const u = d.createBuffer({ label: 'sky dome', size: DOME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const run = (p: GPUComputePipeline, label: string, entries: GPUBindGroupEntry[], x: number, y: number) => { const enc = d.createCommandEncoder({ label }), pass = enc.beginComputePass({ label }); pass.setPipeline(p); pass.setBindGroup(0, d.createBindGroup({ label, layout: p.getBindGroupLayout(0), entries })); pass.dispatchWorkgroups(x, y); pass.end(); d.queue.submit([enc.finish()]); };
    try {
      for (const [x, y] of domeTiles()) { d.queue.writeBuffer(u, 0, domeWords({ shares, altKm, x, y })); run(this.over, 'sky dome', [...field, { binding: 7, resource: { buffer: u } }, { binding: 8, resource: level(0) }], DOME_TILE / 4, DOME_TILE / 4); await rest(); }
      for (let l = 1; l < DOME_LEVELS; l++) run(this.blur, 'sky dome blur', [{ binding: 0, resource: level(l - 1) }, { binding: 1, resource: level(l) }], Math.ceil((DOME[0] >> l) / 8), Math.ceil((DOME[1] >> l) / 8));
      return out;
    } catch (e) { out.destroy(); throw e; } finally { u.destroy(); }
  }
}
