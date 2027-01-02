import { heard } from '../../../../core/workers/spawn';
import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { AnswerFault } from '../../../../universe/address/faces';
import { computePipeline } from '../../gpu/pipelines.gpu';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../../picture/work-bounds';
import { shadedByCode } from './shade-told';
import type { FlatScene } from '../../debug-picture/scene';
import surfaceHit from '../../shaders/surface-hit.wgsl?raw';
import code from './readings.wgsl?raw';

export const groundReadingsCode = surfaceHit + code;
// source: readings.wgsl GroundReading, in words
export const READING_WORDS = 8;
export interface Tile { readonly face: number; readonly level: number; readonly i: number; readonly j: number; readonly relief?: boolean }
export interface GroundStand {
  readonly tiles: readonly Tile[];
  readonly eyeM: Vec3;
  readonly axes: readonly [right: Vec3, down: Vec3, back: Vec3];
  readonly focalPx: number;
  readonly sunM?: Vec3;
  readonly rows: Pick<FlatScene, 'soil' | 'relief'>;
}

interface Pipes { readonly read: GPUComputePipeline; readonly shade: GPUComputePipeline }
// source: ground/sky.gpu.ts, as many pixels at once as the ground's own passes
const PIXELS_PER_PASS = 65_536;
export interface GroundWords { readonly readings: Uint32Array; readonly shades: Uint32Array; readonly widthPx: number; readonly heightPx: number; readonly stand: GroundStand }
type Told = Result<GroundWords, AnswerFault>;
interface ChipFault { readonly kind: string; readonly cause: unknown }
const chipFault = (cause: unknown): ChipFault => ({ kind: 'chip', cause });
const trouble = ({ cause }: Pick<ChipFault, 'cause'>): Result<never, AnswerFault> => failed({ kind: 'outside-law', law: 'ground readings', says: 'The chip gave no readings of the ground. ' + String(cause) } as const);

export class GroundReadings {
  private readonly waiting: ((told: Told) => void)[] = [];
  private pipelines?: Promise<Result<Pipes, ChipFault>>;
  private ready?: Pipes;
  private mapping = false;
  private sent?: { all: readonly GPUBuffer[]; to: GPUBuffer; bytes: number; widthPx: number; heightPx: number; stand: GroundStand };
  constructor(private readonly device: GPUDevice) {}

  get wanted() { return this.waiting.length > 0 && !this.sent && !!this.ready; }

  private async make(): Promise<Result<Pipes, ChipFault>> {
    const { device } = this, pipe = async (label: string, entryPoint: string, code: () => string): Promise<Result<GPUComputePipeline, ChipFault>> => {
      const module = attempt(() => device.createShaderModule({ label, code: code() }), chipFault);
      return module.ok ? computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint } }) : module;
    };
    const [read, shade] = await Promise.all([pipe('Ground readings', 'readGround', () => groundReadingsCode), pipe('Ground shaded by', 'groundSky', shadedByCode)]);
    if (!read.ok) return read;
    return shade.ok ? succeeded({ read: read.value, shade: shade.value }) : shade;
  }

  async open(): Promise<Result<void, AnswerFault>> {
    const made = await (this.pipelines ??= this.make());
    if (!made.ok) return trouble(made.error);
    this.ready = made.value;
    return succeeded(undefined);
  }

  ask(again: () => void): Promise<Told> {
    if (!this.ready) return Promise.resolve(failed({ kind: 'part-not-in-yet', what: 'the reader of the ground' }));
    return new Promise(told => { this.waiting.push(told); again(); });
  }

  encode(encoder: GPUCommandEncoder, given: readonly GPUBindGroupEntry[], textures: readonly GPUTextureView[], hits: GPUBuffer, widthPx: number, heightPx: number, stand: GroundStand) {
    const { device, ready } = this, bytes = 4 * READING_WORDS * widthPx * heightPx, shadeBytes = 4 * widthPx * heightPx;
    if (!ready || this.sent) return;
    const all: GPUBuffer[] = [];
    const opened = attempt(() => {
      const buffer = (label: string, size: number, usage: number) => { const made = device.createBuffer({ label, size, usage }); all.push(made); return made; };
      const { STORAGE, COPY_SRC, COPY_DST, MAP_READ, UNIFORM } = GPUBufferUsage, from = buffer('Ground readings', bytes, STORAGE | COPY_SRC), shades = buffer('Ground shaded by', shadeBytes, STORAGE | COPY_SRC);
      const to = buffer('Ground readings back', bytes + shadeBytes, MAP_READ | COPY_DST), slices = planRowDispatches(widthPx, heightPx, { pixels: PIXELS_PER_PASS, of: 'the ground readings' });
      const rows = buffer('Ground readings rows', slices.length * UNIFORM_ALIGN_BYTES, UNIFORM | COPY_DST), words = new Uint32Array(rows.size / 4);
      slices.forEach(({ rowStart, rowCount }, i) => { words.set([rowStart, rowCount], i * UNIFORM_ALIGN_BYTES / 4); });
      device.queue.writeBuffer(rows, 0, words);
      const run = (label: string, pipeline: GPUComputePipeline, entries: GPUBindGroupEntry[], rowCount: number) => {
        const pass = encoder.beginComputePass({ label });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }));
        pass.dispatchWorkgroups(Math.ceil(widthPx / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
        pass.end();
      };
      run('Ground readings', ready.read, [...textures.map((resource, binding) => ({ binding, resource })), { binding: 3, resource: { buffer: hits } }, { binding: 4, resource: { buffer: from } }], heightPx);
      const [shape, identity] = textures as [GPUTextureView, GPUTextureView];
      slices.forEach(({ rowCount }, i) => { run('Ground shaded by', ready.shade, [...given, { binding: 11, resource: shape }, { binding: 12, resource: identity },
        { binding: 14, resource: { buffer: rows, offset: i * UNIFORM_ALIGN_BYTES, size: 16 } }, { binding: 15, resource: { buffer: shades } }], rowCount); });
      encoder.copyBufferToBuffer(from, 0, to, 0, bytes);
      encoder.copyBufferToBuffer(shades, 0, to, bytes, shadeBytes);
      return { all, to, bytes, widthPx, heightPx, stand };
    }, chipFault);
    if (opened.ok) this.sent = opened.value;
    else {
      all.forEach(buffer => { buffer.destroy(); });
      this.tell(trouble(opened.error));
    }
  }

  submitted() {
    const { sent } = this;
    if (!sent || this.mapping) return;
    this.mapping = true;
    heard(attemptAsync(async () => {
      await sent.to.mapAsync(GPUMapMode.READ);
      return { readings: new Uint32Array(sent.to.getMappedRange(0, sent.bytes)).slice(), shades: new Uint32Array(sent.to.getMappedRange(sent.bytes)).slice(), widthPx: sent.widthPx, heightPx: sent.heightPx, stand: sent.stand };
    }, chipFault).then(read => {
      this.sent = undefined;
      this.mapping = false;
      sent.all.forEach(buffer => { buffer.destroy(); });
      this.tell(read.ok ? read : trouble(read.error));
    }), 'Reading the ground under the picture');
  }

  setAside() {
    const { sent } = this;
    if (!sent || this.mapping) return;
    this.sent = undefined;
    sent.all.forEach(buffer => { buffer.destroy(); });
    this.tell(failed({ kind: 'part-not-in-yet', what: 'a whole laying of the ground' }));
  }

  tell(told: Told) { for (const hear of this.waiting.splice(0)) hear(told); }

  destroy() { this.tell(trouble({ cause: 'The picture was closed.' })); this.sent?.all.forEach(buffer => { buffer.destroy(); }); }
}
