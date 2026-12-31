import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';
import { computePipeline } from '../../gpu/pipelines.gpu';
import { WORKGROUP_2D } from '../../picture/work-bounds';
import radiance from '../../picture/radiance.wgsl?raw';
import code from './watch.wgsl?raw';

export const watchCode = radiance + code;
export const SEEN_WORDS = 5;
export const ORIGINS = ['not reached yet', 'its own ray', 'its own ray, smoothed with those beside it', 'laid between rays', 'carried over'] as const;
export interface LightBuffers { readonly rays: GPUBuffer; readonly history: GPUBuffer; readonly finished: GPUBuffer; readonly widthPx: number; readonly heightPx: number }
export interface LightWatch { encode(encoder: GPUCommandEncoder, light: LightBuffers): void }
export interface WatchedLight { readonly widthPx: number; readonly heightPx: number; readonly seen: Uint32Array; readonly turn: number; readonly atMs: readonly number[] }

const KEPT_TURNS = 4096;
export class WatchedRays implements LightWatch {
  private seen?: GPUBuffer;
  private readonly now: GPUBuffer;
  private size = [0, 0] as readonly [number, number];
  private turn = 0;
  private readonly atMs: number[] = [];
  private constructor(private readonly device: GPUDevice, private readonly pipeline: GPUComputePipeline, private readonly clockMs: () => number) {
    this.now = device.createBuffer({ label: 'Light watch turn', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  static async open(device: GPUDevice, clockMs: () => number): Promise<Result<WatchedRays, { readonly kind: string; readonly cause?: unknown }>> {
    const label = 'Light watch', module = attempt(() => device.createShaderModule({ label, code: watchCode }), cause => ({ kind: 'chip', cause }));
    if (!module.ok) return module;
    const made = await computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'watchLight' } });
    return made.ok ? succeeded(new WatchedRays(device, made.value, clockMs)) : made;
  }

  encode(encoder: GPUCommandEncoder, { rays, history, finished, widthPx, heightPx }: LightBuffers) {
    const { device } = this, fresh = !this.seen || this.size[0] !== widthPx || this.size[1] !== heightPx;
    if (fresh) {
      this.seen?.destroy();
      this.seen = device.createBuffer({ label: 'Light watch', size: 4 * SEEN_WORDS * widthPx * heightPx, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      this.size = [widthPx, heightPx];
      this.turn = 0;
      this.atMs.length = 0;
    }
    this.atMs[this.turn] = this.clockMs();
    device.queue.writeBuffer(this.now, 0, Uint32Array.of(this.turn, widthPx, heightPx, Number(fresh)));
    const pass = encoder.beginComputePass({ label: 'Light watch' });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [rays, history, finished, this.now, this.seen!].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(Math.ceil(widthPx / WORKGROUP_2D), Math.ceil(heightPx / WORKGROUP_2D));
    pass.end();
    if (this.turn < KEPT_TURNS) this.turn++;
  }

  async read(): Promise<Result<WatchedLight, AnswerFault>> {
    const { device, seen, size: [widthPx, heightPx], turn } = this;
    if (!seen) return failed({ kind: 'part-not-in-yet', what: 'a light picture drawn since the watch began' });
    const back = device.createBuffer({ label: 'Light watch back', size: seen.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const read = await attemptAsync(async () => {
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(seen, 0, back, 0, seen.size);
      device.queue.submit([encoder.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      return { widthPx, heightPx, seen: new Uint32Array(back.getMappedRange()).slice(), turn, atMs: this.atMs.slice() };
    }, cause => ({ kind: 'outside-law', law: 'light watch', says: 'The chip gave no ages. ' + String(cause) } as const));
    back.destroy();
    return read;
  }

  destroy() { this.seen?.destroy(); this.now.destroy(); }
}
