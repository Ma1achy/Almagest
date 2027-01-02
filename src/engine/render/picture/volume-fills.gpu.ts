import { heard } from '../../../core/workers/spawn';
import { compiled, computePipeline } from '../gpu/pipelines.gpu';
import type { VolumeFill } from './contract';
import type { PackedMatter } from './pack';
import type { VolumeStore } from './volume-store';
import { partsIn } from '../memory/room';
import { FILL_STEPS_PER_FRAME, UNIFORM_ALIGN_BYTES } from './work-bounds';

export interface PartFill extends VolumeFill { readonly hookId: number }

const UNIFORM_BYTES = 16;
interface Filled { readonly work: string; readonly revision: number; readonly at: string; store: GPUBuffer; step: number; whole?: boolean }

export class VolumeFills {
  finished = 0;
  private readonly pipes = new Map<PartFill, readonly GPUComputePipeline[]>();
  private readonly opening = new Set<PartFill>();
  private readonly filled = new Map<string, Filled>();
  private inWork?: string;
  private uniform?: GPUBuffer;
  private work?: GPUBuffer;
  private bindings?: GPUBindGroupLayout;

  constructor(private readonly device: GPUDevice, private readonly fills: readonly PartFill[], private readonly wake: () => void) {}

  moved(store: GPUBuffer | undefined): void {
    if (store) for (const one of this.filled.values()) one.store = store;
    else this.filled.clear();
  }

  done(colour: string): boolean { return !!this.filled.get(colour)?.whole; }

  get steps(): number { return [...this.filled.values()].reduce((sum, { step }) => sum + step, 0); }

  get bytes(): number { return (this.uniform?.size ?? 0) + (this.work?.size ?? 0); }

  private next(matter: PackedMatter, volumes: VolumeStore, store: GPUBuffer) {
    const seen = new Set<string>();
    let todo: { fill: PartFill; keys: readonly string[]; going: Filled } | undefined;
    for (const { hookId, keys } of matter.customBlocks) {
      const fill = this.fills.find(one => one.hookId === hookId), [work, colour] = keys;
      const block = colour === undefined ? undefined : volumes.block(colour);
      if (!fill || !block?.room || work === undefined || colour === undefined) continue;
      seen.add(colour);
      const at = [work, colour].map(key => volumes.first(key)).join();
      let going = this.filled.get(colour);
      if (!going || going.revision !== block.revision || going.at !== at || going.store !== store) {
        going = { work, revision: block.revision, at, store, step: this.inWork === work ? fill.bandsFrom : 0 };
        this.filled.set(colour, going);
      }
      if (going.step < fill.steps.length) todo ??= { fill, keys, going };
    }
    for (const colour of this.filled.keys()) if (!seen.has(colour)) this.filled.delete(colour);
    return todo;
  }

  waiting(matter: PackedMatter, volumes: VolumeStore, store: GPUBuffer | undefined): boolean {
    const wanted = matter.customBlocks.some(({ hookId, keys }) => !!volumes.block(keys[1] ?? '')?.room && this.fills.some(fill => fill.hookId === hookId));
    return wanted && (!store || !!this.next(matter, volumes, store));
  }

  private layout(): GPUBindGroupLayout {
    return this.bindings ??= this.device.createBindGroupLayout({ label: 'Fill volumes', entries: (['uniform', 'storage', 'storage'] as const).map((type, binding) =>
      ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } })) });
  }

  private open(fill: PartFill): void {
    if (this.opening.has(fill)) return;
    this.opening.add(fill);
    const { device } = this, module = device.createShaderModule({ label: 'Fill volumes', code: fill.modules.join('\n') });
    const entries = [...new Set(fill.steps.map(({ entry }) => entry))];
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.layout()] });
    heard(compiled(entries.map(entryPoint => computePipeline(device, 'Fill volumes ' + entryPoint, { label: 'Fill volumes', layout, compute: { module, entryPoint } }))).then(made => {
      if (made.ok) this.pipes.set(fill, fill.steps.map(({ entry }) => made.value[entries.indexOf(entry)]!));
      this.wake();
    }), 'Could not open what fills a volume');
  }

  encode(encoder: GPUCommandEncoder, matter: PackedMatter, volumes: VolumeStore, store: GPUBuffer, stoodMs?: number): void {
    const todo = this.next(matter, volumes, store);
    if (!todo) return;
    const { fill, keys, going } = todo, pipes = this.pipes.get(fill), { device } = this;
    if (!pipes) { this.open(fill); return; }
    if (!this.work || this.work.size < fill.workBytes) {
      this.work?.destroy();
      this.work = device.createBuffer({ label: 'Fill volumes, work', size: fill.workBytes, usage: GPUBufferUsage.STORAGE });
      this.inWork = undefined;
    }
    if (going.step >= fill.bandsFrom && this.inWork !== going.work) going.step = 0;
    if (going.step < fill.bandsFrom) this.inWork = undefined;
    const steps = fill.steps.slice(going.step, going.step + FILL_STEPS_PER_FRAME * partsIn(stoodMs));
    this.uniform ??= device.createBuffer({ label: 'Fill volumes', size: UNIFORM_ALIGN_BYTES * FILL_STEPS_PER_FRAME * partsIn(Infinity), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    for (const [i, { first, order, groups }] of steps.entries()) {
      device.queue.writeBuffer(this.uniform, i * UNIFORM_ALIGN_BYTES, Uint32Array.of(volumes.first(keys[0]!), volumes.first(keys[1]!), first, order));
      const pass = encoder.beginComputePass({ label: 'Fill volumes' });
      pass.setPipeline(pipes[going.step]!);
      pass.setBindGroup(0, device.createBindGroup({ label: 'Fill volumes', layout: this.layout(), entries: [
        { binding: 0, resource: { buffer: this.uniform, offset: i * UNIFORM_ALIGN_BYTES, size: UNIFORM_BYTES } }, { binding: 1, resource: { buffer: store } }, { binding: 2, resource: { buffer: this.work } },
      ] }));
      pass.dispatchWorkgroups(groups);
      pass.end();
      going.step++;
      if (going.step === fill.bandsFrom) this.inWork = going.work;
    }
    if (going.step === fill.steps.length) {
      this.finished++;
      going.whole = true;
    }
    this.wake();
  }

  destroy(): void {
    this.uniform?.destroy();
    this.work?.destroy();
  }
}
