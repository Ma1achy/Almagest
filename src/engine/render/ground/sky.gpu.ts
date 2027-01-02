import { retire } from '../gpu/memory/retired.gpu';
import { textureBytes } from '../gpu/memory/size';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { computePipeline, type Compiled, type PipelineFault } from '../gpu/pipelines.gpu';
import { groundSkyCode } from '../matter/surface/shader';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../picture/work-bounds';

// source: OURS, as many as the ground's own passes shade at once
const PIXELS_PER_PASS = 65_536;

export class GroundSky {
  private pipeline?: Compiled<GPUComputePipeline>;
  private texture?: GPUTexture;
  private skyBytes = 0;
  private rows?: GPUBuffer;
  constructor(private readonly device: GPUDevice) {}

  get bytes() { return this.skyBytes + (this.rows?.size ?? 0); }

  open(wake: () => void): Result<boolean, PipelineFault> {
    if (this.pipeline) return this.pipeline.ok ? succeeded(true) : this.pipeline;
    if (this.asked) return succeeded(false);
    this.asked = true;
    const label = 'Ground sky', { device } = this;
    const module = attempt(() => device.createShaderModule({ label, code: groundSkyCode() }),
      cause => ({ kind: 'pipeline', label, message: 'Could not open ' + label, cause } as const));
    if (!module.ok) return this.pipeline = module;
    heard(computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'groundSky' } })
      .then(made => { this.pipeline = made; wake(); }), 'Compiling ' + label);
    return succeeded(false);
  }
  private asked = false;

  view(width: number, height: number) {
    if (this.texture?.width !== width || this.texture.height !== height) {
      const descriptor: GPUTextureDescriptor = { label: 'Ground sky', format: 'rgba32uint', size: [width, height],
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING };
      const next = this.device.createTexture(descriptor);
      retire(this.device, this.texture);
      this.texture = next;
      this.skyBytes = textureBytes(descriptor);
    }
    return this.texture.createView();
  }

  encode(encoder: GPUCommandEncoder, given: GPUBindGroupEntry[], contacts: GPUTextureView[], width: number, height: number): Result<undefined, { readonly kind: 'part-not-in-yet'; readonly what: string }> {
    if (!this.pipeline?.ok) return failed({ kind: 'part-not-in-yet', what: 'the light on ground' } as const);
    const pipeline = this.pipeline.value, slices = planRowDispatches(width, height, { pixels: PIXELS_PER_PASS, of: 'the light on ground' });
    const rows = this.rows ??= this.device.createBuffer({ label: 'Ground sky rows', size: 64 * UNIFORM_ALIGN_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const words = new Uint32Array(slices.length * UNIFORM_ALIGN_BYTES / 4);
    slices.forEach(({ rowStart, rowCount }, i) => words.set([rowStart, rowCount], i * UNIFORM_ALIGN_BYTES / 4));
    this.device.queue.writeBuffer(rows, 0, words);
    const views = contacts.map((resource, i) => ({ binding: 11 + i, resource }));
    slices.forEach(({ rowCount }, i) => {
      const pass = encoder.beginComputePass({ label: 'Ground sky' });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
        entries: [...given, ...views, { binding: 14, resource: { buffer: rows, offset: i * UNIFORM_ALIGN_BYTES, size: 16 } }] }));
      pass.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
      pass.end();
    });
    return succeeded(undefined);
  }

  destroy() {
    this.texture?.destroy();
    this.rows?.destroy();
    this.rows = this.texture = undefined;
    this.skyBytes = 0;
  }
}
