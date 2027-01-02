import { heard } from '../../../core/workers/spawn';
import type { VolumeMeasure } from './contract';
import type { PackedMatter } from './pack';
import type { VolumeStore } from './volume-store';
import { MEASURE_BLEND_FRAMES } from './work-bounds';

export interface PartMeasure extends VolumeMeasure { readonly hookId: number }

const MATTER_BLOCKS = 2, ANSWER_BYTES = 16, UNIFORM_BYTES = 16;
interface Going { step: number }

export class VolumeMeasures {
  finished = 0;
  private readonly answered = new Map<string, number>();
  private readonly going = new Map<string, Going>();
  private uniform?: GPUBuffer;
  private back?: GPUBuffer;
  private copied?: (answer: Float32Array) => void;
  private closed = false;

  constructor(private readonly device: GPUDevice, private readonly layout: GPUBindGroupLayout, private readonly measures: readonly PartMeasure[], private readonly wake: () => void) {}

  private pipes?: readonly GPUComputePipeline[];
  missing: string | undefined = 'the programs that measure it are being made';
  // source: OURS, a galaxy is drawn with the escape of its light unmeasured until the programs that measure it stand
  opened(pipes: readonly GPUComputePipeline[] | 'refused'): void {
    if (pipes === 'refused') this.missing = 'the device refused the programs that measure it';
    else { this.pipes = pipes; this.missing = undefined; }
    this.wake();
  }

  get steps(): number { return [...this.going.values()].reduce((sum, { step }) => sum + step, 0); }

  get bytes(): number { return (this.uniform?.size ?? 0) + (this.back?.size ?? 0); }

  done(colour: string): number { return this.answered.get(colour) ?? 0; }

  private next(matter: PackedMatter, volumes: VolumeStore) {
    if (!this.pipes) return;
    for (const { hookId, keys } of matter.customBlocks) {
      const at = this.measures.findIndex(measure => measure.hookId === hookId), measure = this.measures[at], colour = keys[1];
      const block = colour === undefined ? undefined : volumes.block(colour);
      if (measure && block && !(block.data[measure.knownFloat]! > 0)) return { at, measure, keys, block };
    }
  }

  waiting(matter: PackedMatter, volumes: VolumeStore): boolean { return !!this.copied || !!this.next(matter, volumes); }

  encode(encoder: GPUCommandEncoder, matter: PackedMatter, volumes: VolumeStore, store: GPUBuffer): void {
    for (const { keys } of matter.customBlocks) if (volumes.renewed(keys.slice(0, MATTER_BLOCKS))) this.going.delete(keys[1]!);
    if (this.copied) return;
    const todo = this.next(matter, volumes);
    if (!todo || !this.pipes) return;
    const { at, measure, keys, block } = todo, { pieces, groups } = measure, going = this.going.get(block.key) ?? { step: 0 }, { step } = going;
    this.going.set(block.key, going);
    const sums = step === pieces, left = pieces + MEASURE_BLEND_FRAMES - step;
    const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.uniform ??= this.device.createBuffer({ label: 'Volume measures', size: UNIFORM_BYTES, usage });
    this.device.queue.writeBuffer(this.uniform, 0, Uint32Array.of(volumes.first(keys[0]!), volumes.first(block.key), volumes.first(keys[2]!), step < pieces ? step : left));
    const pass = encoder.beginComputePass({ label: 'Measure volumes' });
    pass.setBindGroup(0, this.device.createBindGroup({ label: 'Volume measures', layout: this.layout, entries: [
      { binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: { buffer: store } },
    ] }));
    if (sums) {
      pass.setPipeline(this.pipes[3 * at + 1]!);
      pass.dispatchWorkgroups(1, 1, 1);
    }
    pass.setPipeline(this.pipes[3 * at + (step < pieces ? 0 : 2)]!);
    pass.dispatchWorkgroups(step < pieces ? groups : 1, 1, 1);
    pass.end();
    going.step++;
    if (left > 1) return;
    this.back ??= this.device.createBuffer({ label: 'Volume measures, read', size: ANSWER_BYTES, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    encoder.copyBufferToBuffer(store, 16 * volumes.first(block.key) + 4 * measure.answerFloat, this.back, 0, ANSWER_BYTES);
    this.copied = answer => { block.learn?.(answer); this.answered.set(block.key, this.done(block.key) + 1); };
  }

  submitted(): void {
    const { copied, back } = this;
    if (!copied || !back || back.mapState !== 'unmapped') return;
    heard(back.mapAsync(GPUMapMode.READ).then(() => {
      if (this.closed) return;
      copied(new Float32Array(back.getMappedRange()).slice());
      back.unmap();
      this.finished++;
    }).finally(() => {
      this.copied = undefined;
      this.wake();
    }), 'Could not read what a volume measured');
  }

  destroy(): void {
    this.closed = true;
    this.uniform?.destroy();
    this.back?.destroy();
  }
}
