/** Stored depth toward the star, made on the chip after the maps of cloud: a tile of one level at a time, from the top down (toward.wgsl). */
import { computePipeline } from '../../photometric/gpu/pipelines';
import toward from './toward.wgsl?raw';
import { fieldCode, frameAt, type V3, type VolAt } from './sky';

export const towardCode = (grown = false) => `${fieldCode(grown)}\n${toward}`;
export const FILL_BYTES = 112, FILL_TILE = 64;
/** Struct Fill of toward.wgsl. `eye`: direction of the point under it, which the frame stands on; `star`: toward it, planet axes. */
export function fillWords(o: { eye: V3; star: V3; vol: VolAt; first: number; level: number; x: number; y: number }): ArrayBuffer {
  const b = new ArrayBuffer(FILL_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.eye, [E, N] = frameAt(Z), on = (v: V3) => [E, N, Z].map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]), [e, n] = frameAt(o.vol.c), v = o.vol;
  f.set([...on(v.c), 0, ...on(e), 0, ...on(n), 0, ...on(o.star), 0, 2 * v.half / v.cells, v.half, v.top, 0]); u.set([o.first, v.cells, v.levels, o.level, o.x, o.y, FILL_TILE, 0], 20); return b;
}
/** Bytes of a block: a half for each number. A side has an even number of cells (toward.wgsl writes two at once). */
export const volBytes = (v: VolAt) => { if (v.cells % 2) throw new Error('A block of star depth needs an even number of cells a side'); return 2 * v.cells * v.cells * v.levels; };
export class TowardMaker {
  private constructor(private readonly d: GPUDevice, private readonly pipe: GPUComputePipeline) {}
  static async make(d: GPUDevice, grown = false): Promise<TowardMaker> { return new TowardMaker(d, await computePipeline(d, 'cloud toward the star', { label: 'cloud toward the star', layout: 'auto', compute: { module: d.createShaderModule({ label: 'cloud toward the star', code: towardCode(grown) }), entryPoint: 'stars' } })); }
  /** `field`: the buffers of field.wgsl (sky, maps, clear tables, billows); `more`: where the maps go on. `into`: holds the blocks one after the other. `rest` is waited for between two pieces. */
  async fill(o: { eye: V3; star: V3; vols: readonly VolAt[] }, field: readonly GPUBuffer[], more: readonly GPUBuffer[], into: GPUBuffer, rest: () => Promise<void> = async () => {}, towers: readonly GPUBindGroupEntry[] = []): Promise<void> {
    const d = this.d; let first = 0;
    for (const vol of o.vols) {
      for (let level = vol.levels - 1; level >= 0; level--) for (let y = 0; y < vol.cells; y += FILL_TILE) for (let x = 0; x < vol.cells; x += FILL_TILE) {
        const u = d.createBuffer({ label: 'cloud toward the star', size: FILL_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(u, 0, fillWords({ ...o, vol, first, level, x, y }));
        const enc = d.createCommandEncoder({ label: 'cloud toward the star' }), pass = enc.beginComputePass({ label: 'cloud toward the star' }); pass.setPipeline(this.pipe);
        pass.setBindGroup(0, d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [...[...field, u, into].map((buffer, binding) => ({ binding, resource: { buffer } })), ...more.map((buffer, i) => ({ binding: 11 + i, resource: { buffer } })), ...towers] })); pass.dispatchWorkgroups(FILL_TILE / 8, FILL_TILE / 8); pass.end(); d.queue.submit([enc.finish()]); await rest(); u.destroy();
      }
      first += vol.cells * vol.cells * vol.levels;
    }
  }
}
