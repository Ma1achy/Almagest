import { succeeded } from '../../../../../core/result';
import { heard, noteFault } from '../../../../../core/workers/spawn';
import { compiled, renderPipeline, computePipeline } from '../../../gpu/pipelines.gpu';
import { retire } from '../../../gpu/memory/retired.gpu';
import type { Moment } from '../../../../../universe/time/clock';
import numbersWgsl from '../../../../../core/math/numbers.wgsl?raw';
import nightWgsl from './pass.wgsl?raw';
import srgbWgsl from '../../../shaders/srgb.wgsl?raw';
import { resolveWgslModule } from '../../../gpu/wgsl-modules';
import type { NightObs } from '../../../../../makers/cosmos/galaxy/obs';
import { NIGHT_BYTES, nightRow } from './palette';

export interface NightLight {
  obs: NightObs; width: number; height: number; focalPx: number; arcsec2: number; clock: Moment;
  flux: GPUBuffer; packed: boolean; meter: GPUBuffer; wide: boolean;
}
export class NightPass {
  private readonly module: GPUShaderModule; private readonly row: GPUBuffer; private readonly smooth: GPUSampler;
  private readonly tones = new Map<GPUTextureFormat, GPURenderPipeline>();
  private shrink?: GPUComputePipeline; private coarse?: GPUTexture; private asked = ''; private failed = false;
  pending = false;
  constructor(private readonly device: GPUDevice, private readonly onReady: () => void) {
    this.module = device.createShaderModule({ code: resolveWgslModule('engine/render/camera/senses/night/pass.wgsl', { 'engine/render/camera/senses/night/pass.wgsl': nightWgsl, 'engine/render/shaders/srgb.wgsl': srgbWgsl, 'core/math/numbers.wgsl': numbersWgsl }), label: 'night vision' });
    this.row = device.createBuffer({ label: 'night vision', size: NIGHT_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.smooth = device.createSampler({ label: 'night vision', magFilter: 'linear', minFilter: 'linear' });
  }
  private ready(format: GPUTextureFormat) {
    const tone = this.tones.get(format);
    if ((!this.shrink || !tone) && this.asked !== format) {
      this.asked = format; const { module, device } = this;
      heard(compiled([this.shrink ? Promise.resolve(succeeded(this.shrink)) : computePipeline(device, 'night vision, coarse', { label: 'night_shrink', layout: 'auto', compute: { module, entryPoint: 'night_shrink' } }),
        renderPipeline(device, 'night tone', { label: 'night_tone', layout: 'auto', vertex: { module, entryPoint: 'night_full' }, fragment: { module, entryPoint: 'night_tone', targets: [{ format }] } })])
        .then(result => {
          if (result.ok) { this.shrink = result.value[0]; this.tones.set(format, result.value[1]); }
          else { this.failed = true; noteFault(result.error.message); }
          this.onReady();
        }), 'The night eye could not start');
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
