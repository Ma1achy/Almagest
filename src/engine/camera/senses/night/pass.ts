/** Night vision on the graphics card (engine/camera/senses/night/pass.wgsl), in place of the finished picture: a coarse picture for the halo in a small compute step, then the tube or the camcorder's screen. */
import { computePipeline } from '../../../gpu/pipelines';
import { retire } from '../../../gpu/memory/retired';
import type { Moment } from '../../../../universe/time/clock';
import nightWgsl from './pass.wgsl?raw';
import { NIGHT_BYTES, nightRow, type NightObs } from './palette';

export interface NightLight {
  obs: NightObs; width: number; height: number; focalPx: number; arcsec2: number; clock: Moment;
  /** The picture's light behind the lens, whether four pixels share a place in it, and the light meter's state, which counts whole stops when `wide`. */
  flux: GPUBuffer; packed: boolean; meter: GPUBuffer; wide: boolean;
}
export class NightPass {
  private readonly module: GPUShaderModule; private readonly row: GPUBuffer; private readonly smooth: GPUSampler;
  private readonly tones = new Map<GPUTextureFormat, GPURenderPipeline>();
  private shrink?: GPUComputePipeline; private coarse?: GPUTexture; private asked = ''; private failed = false;
  /** The shaders are not there yet: another frame shows it. */
  pending = false;
  constructor(private readonly device: GPUDevice, private readonly onReady: () => void) {
    this.module = device.createShaderModule({ code: nightWgsl, label: 'night vision' });
    this.row = device.createBuffer({ label: 'night vision', size: NIGHT_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.smooth = device.createSampler({ label: 'night vision', magFilter: 'linear', minFilter: 'linear' });
  }
  private ready(format: GPUTextureFormat) {
    const tone = this.tones.get(format);
    if ((!this.shrink || !tone) && this.asked !== format) {
      this.asked = format; const { module, device } = this;
      void Promise.all([this.shrink ?? computePipeline(device, 'night vision, coarse', { label: 'night_shrink', layout: 'auto', compute: { module, entryPoint: 'night_shrink' } }),
        device.createRenderPipelineAsync({ label: 'night_tone', layout: 'auto', vertex: { module, entryPoint: 'night_full' }, fragment: { module, entryPoint: 'night_tone', targets: [{ format }] } })])
        .then(([shrink, made]) => { this.shrink = shrink; this.tones.set(format, made); this.onReady(); }, (e: unknown) => { this.failed = true; this.onReady(); console.error('Night vision did not compile.', e); });
    }
    return this.shrink && tone ? { shrink: this.shrink, tone } : null;
  }
  encode(enc: GPUCommandEncoder, target: () => GPUTextureView, format: GPUTextureFormat, o: NightLight) {
    this.pending = false; if (this.failed) return;
    const pipes = this.ready(format), { device: dev } = this; if (!pipes) { this.pending = true; return; }
    const row = nightRow(o.obs, o.width, o.height, o.focalPx, o.arcsec2, o.wide, o.packed, o.clock), size: [number, number] = [Math.ceil(o.width / row[2]!), Math.ceil(o.height / row[2]!)];
    dev.queue.writeBuffer(this.row, 0, row);
    if (this.coarse?.width !== size[0] || this.coarse.height !== size[1]) { retire(dev, this.coarse); this.coarse = dev.createTexture({ label: 'night vision, coarse', size, format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
    const view = this.coarse.createView(), buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } }), p = enc.beginComputePass({ label: 'night_shrink' });
    p.setPipeline(pipes.shrink); p.setBindGroup(0, dev.createBindGroup({ layout: pipes.shrink.getBindGroupLayout(0), entries: [buffer(0, this.row), buffer(1, o.flux), { binding: 3, resource: view }] }));
    p.dispatchWorkgroups(Math.ceil(size[0] / 8), Math.ceil(size[1] / 8)); p.end();
    const q = enc.beginRenderPass({ label: 'night vision', colorAttachments: [{ view: target(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
    q.setPipeline(pipes.tone); q.setBindGroup(0, dev.createBindGroup({ layout: pipes.tone.getBindGroupLayout(0), entries: [buffer(0, this.row), buffer(1, o.flux), buffer(2, o.meter), { binding: 4, resource: view }, { binding: 5, resource: this.smooth }] }));
    q.draw(3); q.end();
  }
  destroy() { this.coarse?.destroy(); this.row.destroy(); }
}
