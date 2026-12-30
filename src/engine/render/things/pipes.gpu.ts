import { attempt, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { compiled, renderPipeline, type PipelineFault } from '../gpu/pipelines.gpu';

export interface ThingPipes { readonly see: GPURenderPipeline; readonly shade: GPURenderPipeline }

export function thingLayouts(device: GPUDevice) {
  const V = GPUShaderStage.VERTEX, F = GPUShaderStage.FRAGMENT;
  const storage = (binding: number, visibility: number): GPUBindGroupLayoutEntry => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
  const placed = device.createBindGroupLayout({ label: 'Things placed', entries: [
    { binding: 0, visibility: V | F, buffer: { type: 'uniform', hasDynamicOffset: true } },
    storage(1, V | F), storage(2, V | F), storage(3, V | F), storage(4, V), storage(5, V), storage(6, V | F),
    { binding: 8, visibility: V | F, buffer: { type: 'uniform' } }, storage(9, V | F),
    { binding: 10, visibility: F, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
    { binding: 11, visibility: F, sampler: { type: 'comparison' } },
  ] });
  const matter = device.createBindGroupLayout({ label: 'Things matter', entries: [storage(0, F)] });
  return { placed, both: device.createPipelineLayout({ label: 'Things', bindGroupLayouts: [placed, matter] }),
    alone: device.createPipelineLayout({ label: 'Things shade', bindGroupLayouts: [placed] }) };
}

// The two stages of each kind, made when the kind is first near.
export class ProgramPipes {
  private readonly made = new Map<string, Result<ThingPipes, PipelineFault> | 'coming'>();
  readonly layouts;
  waiting = 0;
  constructor(private readonly device: GPUDevice, private readonly format: GPUTextureFormat) { this.layouts = thingLayouts(device); }

  of({ id, code }: { readonly id: string; readonly code: string }) {
    const known = this.made.get(id);
    if (known) return known;
    this.made.set(id, 'coming');
    this.waiting++;
    heard(this.make(id, code).then(pipes => { this.made.set(id, pipes); this.waiting--; }), `Could not open the shaders of '${id}'`);
    return 'coming';
  }

  private async make(id: string, code: string): Promise<Result<ThingPipes, PipelineFault>> {
    const { device, layouts, format } = this, label = 'Things ' + id;
    const opened = attempt(() => device.createShaderModule({ label, code }), (cause): PipelineFault => ({ kind: 'pipeline', label, cause, message: `Could not read the shader of '${id}'` }));
    if (!opened.ok) return opened;
    const module = opened.value, primitive: GPUPrimitiveState = { topology: 'triangle-list', cullMode: 'none' };
    const depthStencil: GPUDepthStencilState = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' };
    const pipes = await compiled([
      renderPipeline(device, label, { label, layout: layouts.both, primitive, depthStencil, vertex: { module, entryPoint: 'thingVertex' }, fragment: { module, entryPoint: 'thingPixel', targets: [{ format }] } }),
      renderPipeline(device, label + ' shade', { label: label + ' shade', layout: layouts.alone, primitive, depthStencil, vertex: { module, entryPoint: 'shadeVertex' } }),
    ]);
    return pipes.ok ? { ok: true, value: { see: pipes.value[0], shade: pipes.value[1] } } : pipes;
  }
}
