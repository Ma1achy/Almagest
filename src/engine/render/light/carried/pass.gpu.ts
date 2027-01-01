import { attempt, failed, succeeded } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { compiled, computePipeline, type PipelineFault } from '../../gpu/pipelines.gpu';
import { hitCode, type HitKind } from '../../picture/within-pixel/hit-code';
import { placeInPixel } from '../../picture/within-pixel/places';
import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../../picture/work-bounds';
import carry from './carry.wgsl?raw';
import { bodyIn, CARRIED_FLOATS, CARRY_BYTES, carriedRows, carryWords, type CarriedView } from './view';

export const carryCode = (kind: HitKind) => hitCode(carry, kind);
export const KEPT_BYTES = 64;
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'carried light', says: String(cause) });

// source: OURS, the last picture of bodies that take many frames to draw stands in every frame, carried to where they are now, until the next is whole
export class CarriedHits {
  private buffer?: GPUBuffer;
  private bodies?: GPUBuffer;
  private views?: GPUBuffer;
  private last?: { readonly key: string; readonly view: CarriedView };
  private pipes?: Readonly<Record<HitKind, GPUComputePipeline>>;
  private broken?: PipelineFault;
  private opening = false;
  private turns = 0;
  private given: ReadonlyMap<string, number> = new Map();
  private standing?: ReadonlyMap<string, number>;

  constructor(private readonly device: GPUDevice, private readonly wake: () => void) {}

  get waiting(): boolean { return this.opening; }
  get bytes(): number { return [this.buffer, this.bodies, this.views].reduce((sum, held) => sum + (held?.size ?? 0), 0); }
  get revision(): string { return this.last && this.pipes ? this.last.key : ''; }
  get kept(): { readonly key: string; readonly view: CarriedView; readonly buffer: GPUBuffer } | undefined { return this.last && this.buffer && { ...this.last, buffer: this.buffer }; }
  get fault(): string | undefined { return this.broken?.message; }

  open(): void {
    if (this.pipes || this.opening || this.broken) return;
    this.opening = true;
    const pipe = (kind: HitKind) => {
      const label = 'Carry light ' + kind;
      return computePipeline(this.device, label, { label, layout: 'auto', compute: { module: this.device.createShaderModule({ label, code: carryCode(kind) }), entryPoint: 'carryHits' } });
    };
    heard(compiled([pipe('whole'), pipe('look')]).then(made => {
      if (made.ok) this.pipes = { whole: made.value[0], look: made.value[1] };
      else this.broken = made.error;
    }).finally(() => { this.opening = false; this.wake(); }), 'The pass that carries the light of bodies could not be made');
  }

  keep(encoder: GPUCommandEncoder, from: GPUBuffer, view: CarriedView): void {
    const size = view.width * view.height * KEPT_BYTES;
    this.buffer = this.sized(this.buffer, 'Kept light', size, GPUBufferUsage.STORAGE);
    encoder.copyBufferToBuffer(from, 0, this.buffer, 0, size);
    this.last = { key: String(++this.turns), view };
  }

  holds(address: string): boolean { return !!this.pipes && !!this.last && !!bodyIn(this.last.view, address); }

  give(emitters: ReadonlyMap<string, number>): void { this.given = emitters; }
  lightStands(): void { this.standing = this.given; }

  encode({ target, encoder }: SurfaceHitEncodeStep, joins: boolean, now: CarriedView): Answer<void> {
    const { last, pipes, buffer: kept, device } = this;
    if (!last || !pipes || !kept) return failed({ kind: 'part-not-in-yet', what: 'The first picture of a near body' });
    const emitters = this.standing ?? this.given, rows = carriedRows(last.view, now, address => emitters.get(address) ?? 0);
    if (!rows.length) return succeeded(undefined);
    const sent = attempt(() => {
      const { width, height } = target, pipeline = pipes[target.kind ?? 'whole'];
      const slices = planRowDispatches(width, height), stride = Math.max(UNIFORM_ALIGN_BYTES, device.limits.minUniformBufferOffsetAlignment);
      const words = new Uint32Array(slices.length * stride / 4), aside = target.turn === undefined ? [0, 0] as const : placeInPixel(target.turn);
      slices.forEach(({ rowStart }, i) => { words.set(carryWords(last.view, now, rows.length / CARRIED_FLOATS, { width, height, rowStart, joins, aside }), i * stride / 4); });
      this.bodies = this.sized(this.bodies, 'Carried bodies', rows.byteLength, GPUBufferUsage.STORAGE);
      this.views = this.sized(this.views, 'Carried view', words.byteLength, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(this.bodies, 0, rows);
      device.queue.writeBuffer(this.views, 0, words);
      const pass = encoder.beginComputePass({ label: 'Carry light' });
      pass.setPipeline(pipeline);
      slices.forEach(({ rowCount }, i) => {
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: target.buffer } }, { binding: 1, resource: { buffer: this.views!, offset: i * stride, size: CARRY_BYTES } },
          { binding: 2, resource: { buffer: this.bodies! } }, { binding: 3, resource: { buffer: kept } },
        ] }));
        pass.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
      });
      pass.end();
    }, fault);
    if (sent.ok) target.markWritten();
    return sent;
  }

  private sized(held: GPUBuffer | undefined, label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    if (held && held.size >= size) return held;
    held?.destroy();
    return this.device.createBuffer({ label, size: Math.ceil(size / 16) * 16, usage: usage | GPUBufferUsage.COPY_DST });
  }

  destroy(): void { for (const held of [this.buffer, this.bodies, this.views]) held?.destroy(); this.last = undefined; }
}
