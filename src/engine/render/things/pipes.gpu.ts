import { attempt, attemptAsync, failed, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import srgb from '../shaders/srgb.wgsl?raw';
import join from './hits/compose.wgsl?raw';
import { renderPipeline, type PipelineFault } from '../gpu/pipelines.gpu';

import type { SolidProgram } from './scene';

export const SAMPLES = 4;
const COVERS = /const COVERS_BELOW = (\d+)u;/;
const STAGES = ['see', 'shade', 'depth', 'hit', 'see passing', 'shade passing', 'depth passing'] as const;
export type DrawnCode = (program: SolidProgram) => Promise<Result<string, { readonly kind: 'no-drawing'; readonly source: string }>>;
export type Stage = typeof STAGES[number];
// source: OURS, what shows is compiled before its shade, and nothing casts a shade that does not show
const PASSES = { see: ['see', 'shade'], hit: ['hit', 'depth', 'shade'] } as const satisfies Partial<Record<Stage, readonly Stage[]>>;
export type Seeing = keyof typeof PASSES;
export const PASSING = { see: 'see passing', shade: 'shade passing', depth: 'depth passing', hit: 'hit' } as const satisfies Partial<Record<Stage, Stage>>;

export function thingLayouts(device: GPUDevice) {
  const V = GPUShaderStage.VERTEX, F = GPUShaderStage.FRAGMENT;
  const storage = (binding: number, visibility: number): GPUBindGroupLayoutEntry => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
  const placed = device.createBindGroupLayout({ label: 'Things placed', entries: [
    { binding: 0, visibility: V | F, buffer: { type: 'uniform', hasDynamicOffset: true } },
    storage(1, V | F), storage(2, V | F), storage(3, V | F), storage(4, V), storage(5, V), storage(6, V | F),
    { binding: 7, visibility: V, buffer: { type: 'uniform' } },
    { binding: 8, visibility: V | F, buffer: { type: 'uniform' } }, storage(9, V | F),
    { binding: 10, visibility: F, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
    { binding: 11, visibility: F, sampler: { type: 'comparison' } },
    { binding: 12, visibility: F, buffer: { type: 'uniform' } }, { binding: 13, visibility: F, buffer: { type: 'uniform' } },
  ] });
  const matter = device.createBindGroupLayout({ label: 'Things matter', entries: [storage(0, F)] });
  const foremost = device.createBindGroupLayout({ label: 'Things foremost', entries: [{ binding: 0, visibility: F, texture: { sampleType: 'depth' } }] });
  return { placed, foremost, hits: device.createPipelineLayout({ label: 'Things hits', bindGroupLayouts: [placed, matter, foremost] }), both: device.createPipelineLayout({ label: 'Things', bindGroupLayouts: [placed, matter] }),
    alone: device.createPipelineLayout({ label: 'Things shade', bindGroupLayouts: [placed] }) };
}

export class ProgramPipes {
  private readonly made = new Map<string, Result<GPURenderPipeline, PipelineFault> | 'coming'>();
  private readonly modules = new Map<string, Promise<Result<GPUShaderModule, PipelineFault>>>();
  private readonly covers = new Map<string, number>();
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

  of(program: SolidProgram, stage: Stage) {
    const { id } = program, key = `${id} ${stage}`;
    const known = this.made.get(key);
    if (known) return known;
    this.made.set(key, 'coming');
    this.waiting++;
    heard(this.make(program, stage).then(pipe => { this.made.set(key, pipe); this.waiting--; }), `Could not open the shaders of '${id}'`);
    return 'coming';
  }

  whole(program: SolidProgram, seen: Seeing): 'coming' | boolean {
    const made = PASSES[seen].map(stage => this.of(program, stage));
    if (this.coversBelow(program)) made.push(...PASSES[seen].map(stage => this.of(program, PASSING[stage])));
    return made.includes('coming') ? 'coming' : made.every(pipe => pipe !== 'coming' && pipe.ok);
  }

  passes(program: SolidProgram, seen: Seeing): 'coming' | boolean {
    const whole = this.whole(program, seen), made = PASSES[seen].map(stage => this.of(program, PASSING[stage]));
    return whole === 'coming' || made.includes('coming') ? 'coming' : whole && made.every(pipe => pipe !== 'coming' && pipe.ok);
  }

  faultsOf({ id }: SolidProgram): PipelineFault[] {
    return STAGES.flatMap(stage => { const made = this.made.get(`${id} ${stage}`); return !made || made === 'coming' || made.ok ? [] : [made.error]; });
  }

  coversBelow({ id }: SolidProgram): number { return this.covers.get(id) ?? 0; }
  get states(): Record<string, 'ready' | 'coming' | { readonly why: string }> {
    return Object.fromEntries(Array.from(this.made, ([key, made]) => [key, made === 'coming' ? made : made.ok ? 'ready' : { why: made.error.message }]));
  }

  private async open(program: SolidProgram): Promise<Result<GPUShaderModule, PipelineFault>> {
    const { id } = program, label = 'Things ' + id;
    const text = await attemptAsync(() => this.codeOf(program), (cause): PipelineFault => ({ kind: 'pipeline', label, cause, message: `Could not load the drawing of '${id}'` }));
    if (!text.ok) return text;
    if (!text.value.ok) return failed({ kind: 'pipeline', label, cause: text.value.error, message: `There is no drawing beside ${text.value.error.source}` });
    const code = text.value.value;
    this.covers.set(id, Number(COVERS.exec(code)?.[1] ?? 0));
    return attempt(() => this.device.createShaderModule({ label, code }), (cause): PipelineFault => ({ kind: 'pipeline', label, cause, message: `Could not read the shader of '${id}'` }));
  }

  private async make(program: SolidProgram, stage: Stage): Promise<Result<GPURenderPipeline, PipelineFault>> {
    const { device, layouts, seenFormat: format, modules } = this, { id } = program, label = `Things ${id} ${stage}`;
    let opening = modules.get(id);
    if (!opening) modules.set(id, opening = this.open(program));
    const opened = await opening;
    if (!opened.ok) return opened;
    const module = opened.value, primitive: GPUPrimitiveState = { topology: 'triangle-list', cullMode: 'none' };
    const depthStencil: GPUDepthStencilState = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' };
    const vertex: GPUVertexState = { module, entryPoint: 'thingVertex' };
    const described: Record<Stage, GPURenderPipelineDescriptor> = {
      see: { label, layout: layouts.both, primitive, depthStencil, vertex, multisample: { count: SAMPLES }, fragment: { module, entryPoint: 'thingPixel', targets: [{ format }] } },
      shade: { label, layout: layouts.alone, primitive, depthStencil, vertex: { module, entryPoint: 'shadeVertex' } },
      depth: { label, layout: layouts.alone, primitive, depthStencil, vertex },
      'see passing': { label, layout: layouts.both, primitive, depthStencil, vertex, multisample: { count: SAMPLES }, fragment: { module, entryPoint: 'thingPassingPixel', targets: [{ format }] } },
      'shade passing': { label, layout: layouts.alone, primitive, depthStencil, vertex: { module, entryPoint: 'shadePassingVertex' }, fragment: { module, entryPoint: 'shadePassing', targets: [] } },
      'depth passing': { label, layout: layouts.alone, primitive, depthStencil, vertex, fragment: { module, entryPoint: 'thingPassing', targets: [] } },
      hit: { label, layout: layouts.hits, primitive, depthStencil: { ...depthStencil, depthWriteEnabled: false, depthCompare: 'equal' }, vertex, fragment: { module, entryPoint: 'thingHit', targets: [{ format: 'rgba32uint' }, { format: 'rgba32uint' }] } },
    };
    return renderPipeline(device, label, described[stage]);
  }
}
