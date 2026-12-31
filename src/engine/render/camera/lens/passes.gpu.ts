import { heard } from '../../../../core/workers/spawn';
import { broken } from '../../../../core/result';
import { computePipeline } from '../../gpu/pipelines.gpu';

export type Bound = 'read' | 'write';
export interface Made { pipeline?: GPUComputePipeline }

export class Pipelines {
  private asked = 0;
  fault?: string;
  constructor(private readonly device: GPUDevice, private readonly beside?: () => void) {}

  get ready(): boolean { return this.asked === 0; }

  of(label: string, descriptor: GPUComputePipelineDescriptor): Made {
    const { beside } = this;
    if (!beside) return { pipeline: this.device.createComputePipeline(descriptor) };
    const made: Made = {};
    this.asked++;
    heard(computePipeline(this.device, label, descriptor).then(answer => {
      if (answer.ok) made.pipeline = answer.value;
      else this.fault = answer.error.message;
      if (--this.asked === 0) beside();
    }), label + ' could not be made');
    return made;
  }
}

export interface Pass {
  readonly made: Made;
  readonly layout: GPUBindGroupLayout;
  readonly label: string;
}

const SLOT_BYTES = 512;
const SLOTS = 1024;

export class PassBook {
  private readonly params: GPUBuffer;
  private readonly page = new Uint8Array(SLOT_BYTES * SLOTS);
  private readonly names = new WeakMap<GPUBuffer, number>();
  private readonly groups = new Map<string, GPUBindGroup>();
  private named = 0;
  private used = 0;

  constructor(private readonly device: GPUDevice, private readonly label: string, private readonly pipelines = new Pipelines(device)) {
    this.params = device.createBuffer({ label: `${label} numbers`, size: this.page.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  get bytes() { return this.params.size; }

  pass(module: GPUShaderModule, entryPoint: string, bound: readonly Bound[]): Pass {
    const label = `${this.label} ${entryPoint}`;
    const layout = this.device.createBindGroupLayout({
      label,
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
        ...bound.map((use, i) => ({ binding: i + 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: use === 'write' ? 'storage' as const : 'read-only-storage' as const } })),
      ],
    });
    return { label, layout, made: this.pipelines.of(label, { label, layout: this.device.createPipelineLayout({ label, bindGroupLayouts: [layout] }), compute: { module, entryPoint } }) };
  }

  run(encoder: GPUCommandEncoder, pass: Pass, numbers: ArrayBuffer, buffers: readonly GPUBuffer[], [across, down]: readonly [number, number], group = 8): void {
    if (numbers.byteLength > SLOT_BYTES || this.used >= SLOTS) broken(`${pass.label} has no room for its numbers`);
    const offset = SLOT_BYTES * this.used++;
    this.page.set(new Uint8Array(numbers), offset);
    const compute = encoder.beginComputePass({ label: pass.label });
    compute.setPipeline(pass.made.pipeline!);
    compute.setBindGroup(0, this.groupOf(pass, buffers), [offset]);
    compute.dispatchWorkgroups(Math.ceil(across / group), Math.ceil(down / (down > 1 ? group : 1)));
    compute.end();
  }

  upload(): void {
    this.device.queue.writeBuffer(this.params, 0, this.page, 0, this.used * SLOT_BYTES);
    this.used = 0;
  }

  forget(): void { this.groups.clear(); }

  destroy(): void { this.groups.clear(); this.params.destroy(); }

  private groupOf(pass: Pass, buffers: readonly GPUBuffer[]): GPUBindGroup {
    const key = [pass.label, ...buffers.map(buffer => {
      const name = this.names.get(buffer) ?? ++this.named;
      this.names.set(buffer, name);
      return name;
    })].join('|');
    const kept = this.groups.get(key);
    if (kept) return kept;
    const made = this.device.createBindGroup({
      label: pass.label, layout: pass.layout,
      entries: [{ binding: 0, resource: { buffer: this.params, size: SLOT_BYTES } }, ...buffers.map((buffer, i) => ({ binding: i + 1, resource: { buffer } }))],
    });
    this.groups.set(key, made);
    return made;
  }
}
