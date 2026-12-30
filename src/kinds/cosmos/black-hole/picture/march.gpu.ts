import { each } from '../../../../core/math/geometry/components';
import { unpackHalf2 } from '../../../../core/memory/f16';
import { radiance } from '../../../../core/physics/light/planck';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import { len } from '../../../../core/math/vec';
import { computePipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { planckRows } from '../../../../engine/render/light/lens/sky/planck-rows';
import { paths } from '../../../../engine/simulate/light/lens/path/paths';
import { RayTable } from '../../../../engine/simulate/light/lens/mass/table';
import { hottest, makeTables, type HoleDisc } from '../index';
import { HEAD, ROW } from '../disc/rows';
import { tableDistance } from '../disc/distance';
import { marchCode } from './code';
import { marchOf, reachM, windowOf, type EyeOfHole, type MarchSettings, type Window } from './eye';
import type { SeenHole } from './seen';
import type { Projection } from '../../../../engine/render/picture/contract';
import { reachRg } from '../index';

const PATHS = 256, HALF = 128;
// source: WebGPU limit of 16384 texels a strip keeps one submission short.
const stripRows = (wide: number) => Math.max(4, Math.floor(16384 / wide / 4) * 4);

export type MarchFault = { readonly kind: 'hole-march'; readonly message: string };
const fault = (message: string): MarchFault => ({ kind: 'hole-march', message });

export interface Seen {
  readonly window: Window;
  readonly wide: number;
  readonly high: number;
  readonly nmgySr: Float32Array;
  readonly through: Float32Array;
  readonly distanceRg: number;
  readonly rays: RayTable;
}

/** The disc along bent rays, marched in strips and read back: the light by channel in nMgy/sr and the share that passes. */
export class Marcher {
  private pipe?: Promise<Result<GPUComputePipeline, MarchFault>>;
  private table?: { r: number; buffers: readonly [GPUBuffer, GPUBuffer]; rays: RayTable };
  private disc?: { key: string; rows: GPUBuffer; clocks: (t: bigint) => Float32Array; hottest: number; free: () => void };
  private heats?: { key: string; buffer: GPUBuffer };
  private dummy?: { textures: readonly GPUTexture[]; sampler: GPUSampler; ages: GPUBuffer };
  constructor(private readonly device: GPUDevice) {}

  private buffer(label: string, data: ArrayBufferView<ArrayBuffer>, usage = GPUBufferUsage.STORAGE) {
    const buffer = this.device.createBuffer({ label, size: Math.max(16, Math.ceil(data.byteLength / 16) * 16), usage: usage | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  private pipeline() {
    return this.pipe ??= (async () => {
      const label = 'black hole disc';
      const made = await computePipeline(this.device, label, { label, layout: 'auto', compute: { module: this.device.createShaderModule({ label, code: marchCode() }), entryPoint: 'bent' } });
      return made.ok ? succeeded(made.value) : failed(fault(made.error.message));
    })();
  }

  private async tables(disc: HoleDisc) {
    const key = JSON.stringify(disc);
    if (this.disc?.key === key) return succeeded(this.disc);
    const made = await makeTables(disc);
    if (!made.ok) return failed(fault(made.error.message));
    const rows = new Float32Array(4 * ROW.all);
    rows.set(made.value.rows());
    rows[HEAD.indexOf('contrast')] = 1;
    rows.set(made.value.law(), 4 * ROW.law);
    this.disc?.free();
    const buffer = this.buffer('black hole disc rows', rows);
    this.disc = { key, rows: buffer, hottest: hottest(rows), clocks: t => made.value.clocks(t), free: () => { made.value.free(); buffer.destroy(); } };
    return succeeded(this.disc);
  }

  private paths(r: number) {
    if (this.table?.r === r) return this.table;
    this.table?.buffers.forEach(b => b.destroy());
    const { table, all } = paths(r, PATHS, HALF);
    this.table = { r, rays: new RayTable(Float32Array.from(all), r), buffers: [
      this.buffer('black hole paths', new Float32Array(table)), this.buffer('black hole path lengths', new Float32Array(all))] };
    return this.table;
  }

  private rest() {
    if (this.dummy) return this.dummy;
    const texture = () => this.device.createTexture({ label: 'unread gas', dimension: '3d', format: 'r16float', size: [1, 1, 1], usage: GPUTextureUsage.TEXTURE_BINDING });
    return this.dummy = { textures: [texture(), texture()], sampler: this.device.createSampler(), ages: this.buffer('unread ages', new Float32Array(1)) };
  }

  async march(hole: SeenHole, from: EyeOfHole, bands: Bands, view: Projection, settings?: MarchSettings): Promise<Result<Seen | null, MarchFault>> {
    const r = len(from.eye), window = windowOf(from.centreM, reachM(hole), view);
    // source: the table of paths does not hold for an eye as near the horizon as 3 GM/c^2; under two pixels the far light of the disc stands.
    if (!window || r < 3 || reachRg(hole.disc) / r * view.focalPx < 2) return succeeded(null);
    const pipe = await this.pipeline();
    if (!pipe.ok) return pipe;
    const disc = await this.tables(hole.disc);
    if (!disc.ok) return disc;
    const peak = each(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(disc.value.hottest, um, bands.z), 0));
    const units = each(c => 2 ** (Math.ceil(Math.log2(Math.max(peak[c]!, 1e-30))) - 15));
    const march = marchOf(from, window, tableDistance(r), reachRg(hole.disc), units, view, settings);
    const table = this.paths(tableDistance(r)), rest = this.rest(), bandKey = JSON.stringify(bands);
    if (this.heats?.key !== bandKey) {
      this.heats?.buffer.destroy();
      this.heats = { key: bandKey, buffer: this.buffer('black hole heats', planckRows(bands)) };
    }
    this.device.queue.writeBuffer(disc.value.rows, 16 * ROW.clocks, new Float32Array(disc.value.clocks(hole.moment)));
    const { wide, high } = march, rowBytes = Math.ceil(wide * 16 / 256) * 256;
    const seen = this.device.createTexture({ label: 'black hole light', format: 'rgba32uint', size: [wide, high], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC });
    const read = this.device.createBuffer({ label: 'black hole read', size: rowBytes * high, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const uniform = this.device.createBuffer({ label: 'black hole view', size: march.view.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const strip = stripRows(wide);
    const done = await attemptAsync(async () => {
      for (let y = 0; y < high; y += strip) {
        const rows = march.view.slice();
        new Uint32Array(rows.buffer)[19] = y;
        this.device.queue.writeBuffer(uniform, 0, rows);
        const resources: readonly GPUBindingResource[] = [{ buffer: disc.value.rows }, rest.textures[0]!.createView(), rest.textures[1]!.createView(), rest.sampler,
          { buffer: table.buffers[0] }, { buffer: table.buffers[1] }, { buffer: uniform }, seen.createView(), { buffer: this.heats!.buffer }, { buffer: rest.ages }];
        const bindings = [0, 1, 2, 3, 4, 5, 6, 7, 10, 11];
        const encoder = this.device.createCommandEncoder({ label: 'black hole strip' }), pass = encoder.beginComputePass();
        pass.setPipeline(pipe.value);
        pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.value.getBindGroupLayout(0), entries: resources.map((resource, i) => ({ binding: bindings[i]!, resource })) }));
        pass.dispatchWorkgroups(Math.ceil(wide / 8), Math.ceil(Math.min(strip, high - y) / 4));
        pass.end();
        this.device.queue.submit([encoder.finish()]);
        await this.device.queue.onSubmittedWorkDone();
      }
      const encoder = this.device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture: seen }, { buffer: read, bytesPerRow: rowBytes }, [wide, high]);
      this.device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      return new Uint32Array(read.getMappedRange()).slice();
    }, cause => fault('The disc could not be marched. ' + String(cause)));
    seen.destroy(); read.destroy(); uniform.destroy();
    if (!done.ok) return done;
    const nmgySr = new Float32Array(3 * wide * high), through = new Float32Array(wide * high), stride = rowBytes / 4;
    let nearest = Infinity;
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
      const at = y * stride + 4 * x, k = y * wide + x;
      const [a, b] = unpackHalf2(done.value[at]!), [c, t] = unpackHalf2(done.value[at + 1]!);
      nmgySr.set([a * units[0]!, b * units[1]!, c * units[2]!], 3 * k);
      through[k] = t;
      const distance = new Float32Array(done.value.buffer, 4 * (at + 2), 1)[0]!;
      if (distance > 0 && distance < nearest) nearest = distance;
    }
    return succeeded({ window, wide, high, nmgySr, through, distanceRg: Number.isFinite(nearest) ? nearest : r, rays: table.rays });
  }

  destroy() {
    this.disc?.free();
    this.table?.buffers.forEach(b => b.destroy());
    this.heats?.buffer.destroy();
    this.dummy?.textures.forEach(t => t.destroy());
    this.dummy?.ages.destroy();
  }
}
