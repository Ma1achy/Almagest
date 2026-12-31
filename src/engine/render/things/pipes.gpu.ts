import { attempt, attemptAsync, failed, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import srgb from '../shaders/srgb.wgsl?raw';
import join from './hits/compose.wgsl?raw';
import { compiled, renderPipeline, type PipelineFault } from '../gpu/pipelines.gpu';

import type { SolidProgram } from './scene';

export const SAMPLES = 4;
export type DrawnCode = (program: SolidProgram) => Promise<Result<string, { readonly kind: 'no-drawing'; readonly source: string }>>;
export interface ThingPipes { readonly hit: GPURenderPipeline; readonly see: GPURenderPipeline; readonly shade: GPURenderPipeline; readonly depth: GPURenderPipeline }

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
  const foremost = device.createBindGroupLayout({ label: 'Things foremost', entries: [{ binding: 0, visibility: F, texture: { sampleType: 'depth' } }] });
  return { placed, foremost, hits: device.createPipelineLayout({ label: 'Things hits', bindGroupLayouts: [placed, matter, foremost] }), both: device.createPipelineLayout({ label: 'Things', bindGroupLayouts: [placed, matter] }),
    alone: device.createPipelineLayout({ label: 'Things shade', bindGroupLayouts: [placed] }) };
}

export class ProgramPipes {
  private readonly made = new Map<string, Result<ThingPipes, PipelineFault> | 'coming'>();
  readonly layouts;
  waiting = 0;
  readonly seenFormat: GPUTextureFormat;
  private joined?: Result<GPURenderPipeline, PipelineFault>;
  constructor(private readonly device: GPUDevice, private readonly format: GPUTextureFormat, private readonly codeOf: DrawnCode) {
    this.layouts = thingLayouts(device);
    this.seenFormat = format === 'bgra8unorm' ? 'bgra8unorm-srgb' : 'rgba8unorm-srgb';
    this.waiting++;
    heard(this.openJoin().then(pipe => { this.joined = pipe; this.waiting--; }), 'Could not open the join of placed things');
  }
  get join() { return this.joined; }

  private openJoin() {
    const { device, format } = this, label = 'Things joined', module = device.createShaderModule({ label, code: srgb + join });
    const over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    return renderPipeline(device, label, { label, layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format, blend: { color: over, alpha: over } }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' } });
  }

  of(program: SolidProgram) {
    const { id } = program;
    const known = this.made.get(id);
    if (known) return known;
    this.made.set(id, 'coming');
    this.waiting++;
    heard(this.make(program).then(pipes => { this.made.set(id, pipes); this.waiting--; }), `Could not open the shaders of '${id}'`);
    return 'coming';
  }

  private async make(program: SolidProgram): Promise<Result<ThingPipes, PipelineFault>> {
    const { device, layouts, seenFormat: format } = this, { id } = program, label = 'Things ' + id;
    const text = await attemptAsync(() => this.codeOf(program), (cause): PipelineFault => ({ kind: 'pipeline', label, cause, message: `Could not load the drawing of '${id}'` }));
    if (!text.ok) return text;
    if (!text.value.ok) return failed({ kind: 'pipeline', label, cause: text.value.error, message: `There is no drawing beside ${text.value.error.source}` });
    const code = text.value.value;
    const opened = attempt(() => device.createShaderModule({ label, code }), (cause): PipelineFault => ({ kind: 'pipeline', label, cause, message: `Could not read the shader of '${id}'` }));
    if (!opened.ok) return opened;
    const module = opened.value, primitive: GPUPrimitiveState = { topology: 'triangle-list', cullMode: 'none' };
    const depthStencil: GPUDepthStencilState = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' };
    const pipes = await compiled([
      renderPipeline(device, label, { label, layout: layouts.both, primitive, depthStencil, multisample: { count: SAMPLES }, vertex: { module, entryPoint: 'thingVertex' }, fragment: { module, entryPoint: 'thingPixel', targets: [{ format }] } }),
      renderPipeline(device, label + ' shade', { label: label + ' shade', layout: layouts.alone, primitive, depthStencil, vertex: { module, entryPoint: 'shadeVertex' } }),
      renderPipeline(device, label + ' depth', { label: label + ' depth', layout: layouts.alone, primitive, depthStencil, vertex: { module, entryPoint: 'thingVertex' } }),
      renderPipeline(device, label + ' hit', { label: label + ' hit', layout: layouts.hits, primitive, depthStencil: { ...depthStencil, depthWriteEnabled: false, depthCompare: 'equal' },
        vertex: { module, entryPoint: 'thingVertex' }, fragment: { module, entryPoint: 'thingHit', targets: [{ format: 'rgba32uint' }, { format: 'rgba32uint' }] } }),
    ]);
    return pipes.ok ? { ok: true, value: { see: pipes.value[0], shade: pipes.value[1], depth: pipes.value[2], hit: pipes.value[3] } } : pipes;
  }
}
