import { attemptAsync, broken } from '../../../../core/result';
import { heard, noteFault } from '../../../../core/workers/spawn';
import { computePipeline } from '../../gpu/pipelines.gpu';
import { mapSizes } from '../../../run/level/visible';
import type { VolumeBlock } from '../../picture/volume-store';
import { NEBULA_FORM, type DrawnNebula, type GasGrid, type SheetShape } from './contract';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import { ENTRIES, JOB_BYTES, lightWords, SHEET_SIZES, SHEET_STATE, shapeSize, shapeWords, sheetBlocks, sheetBuildCode, sheetPasses, workFloats, type Entry, type SheetPass } from './sheet-job';

export interface MadeSheet { readonly shape: SheetShape; readonly block: VolumeBlock }
export interface SeenNebula { readonly nebula: DrawnNebula; readonly radiusPx: number }
interface Built { readonly n: number; made?: MadeSheet }

export class SheetMaps {
  private readonly held = new Map<string, Built>();
  private pipes?: Promise<{ layout: GPUBindGroupLayout; of: Partial<Record<Entry, GPUComputePipeline>> }>;
  private making: Promise<void> = Promise.resolve();
  private gone = false;
  omitted = 0;
  revision = 0;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {}

  private open() {
    return this.pipes ??= (async () => {
      const { device } = this, visibility = GPUShaderStage.COMPUTE;
      const layout = device.createBindGroupLayout({ label: 'Shell of a nebula', entries: [
        { binding: 0, visibility, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: JOB_BYTES } },
        ...[1, 2, 3].map(binding => ({ binding, visibility, buffer: { type: 'storage' as const } })),
        { binding: 4, visibility, buffer: { type: 'read-only-storage' } },
      ] });
      const module = device.createShaderModule({ label: 'Shell of a nebula', code: sheetBuildCode() });
      const pipelines = device.createPipelineLayout({ bindGroupLayouts: [layout] });
      const made = await Promise.all(ENTRIES.map(entryPoint => computePipeline(device, 'Nebula ' + entryPoint, { layout: pipelines, compute: { module, entryPoint } })));
      const of: Partial<Record<Entry, GPUComputePipeline>> = {};
      for (const [i, pipeline] of made.entries()) {
        if (!pipeline.ok) broken(pipeline.error.message);
        of[ENTRIES[i]!] = pipeline.value;
      }
      return { layout, of };
    })();
  }

  private async build(key: string, shell: Shell, gas: GasGrid, n: number): Promise<MadeSheet> {
    const { layout, of } = await this.open(), { device } = this;
    const own = (size: number, usage: GPUBufferUsageFlags) => device.createBuffer({ label: 'Shell of a nebula', size: Math.ceil(size / 16) * 16, usage });
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const blocks = sheetBlocks(shell, n, gas), shapes = 4 * shapeWords(n), lights = 4 * lightWords(n);
    const job = own(blocks.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST), work = own(4 * workFloats(n), storage);
    const cells = own(Math.max(shapes, lights), storage), state = own(4 * SHEET_STATE, storage), around_ = own(gas.ln.byteLength, storage);
    const back = device.createBuffer({ label: 'Shell of a nebula, read', size: shapes + lights + 4 * SHEET_STATE, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    device.queue.writeBuffer(job, 0, blocks);
    device.queue.writeBuffer(around_, 0, gas.ln);
    const group = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: job, size: JOB_BYTES } },
      ...[work, cells, state, around_].map((buffer, i) => ({ binding: i + 1, resource: { buffer } }))] });
    const passes = sheetPasses(shell.kind, n);
    const run = (list: readonly SheetPass[], keep: (encoder: GPUCommandEncoder) => void) => {
      const encoder = device.createCommandEncoder({ label: 'Shell of a nebula' });
      const pass = encoder.beginComputePass({ label: 'Shell of a nebula' });
      for (const { entry, x, y, block } of list) {
        pass.setPipeline(of[entry]!);
        pass.setBindGroup(0, group, [block * JOB_BYTES]);
        pass.dispatchWorkgroups(x, y);
      }
      pass.end();
      keep(encoder);
      device.queue.submit([encoder.finish()]);
      return device.queue.onSubmittedWorkDone();
    };
    await run(passes.shape, encoder => encoder.copyBufferToBuffer(cells, 0, back, 0, shapes));
    await run(passes.light, encoder => {
      encoder.copyBufferToBuffer(cells, 0, back, shapes, lights);
      encoder.copyBufferToBuffer(state, 0, back, shapes + lights, 4 * SHEET_STATE);
    });
    await back.mapAsync(GPUMapMode.READ);
    const made = back.getMappedRange().slice(0);
    for (const buffer of [job, work, cells, state, around_, back]) buffer.destroy();
    return madeSheet(`${key}/${n}`, made, n, shell.radiusPc);
  }

  choose(seen: readonly SeenNebula[]): void {
    const { want, omitted } = mapSizes(SHEET_SIZES, seen.filter(({ nebula }) => nebula.sheet?.gas), ({ nebula: { address }, radiusPx }) => ({
      key: address, radiusPx, held: this.held.get(address)?.n ?? 0,
    }));
    this.omitted = omitted;
    const wanted = new Set([...want.keys()].map(({ nebula }) => nebula.address));
    for (const address of this.held.keys()) if (!wanted.has(address)) this.held.delete(address);
    for (const [{ nebula: { address, sheet } }, n] of want) {
      const had = this.held.get(address);
      if (had?.n === n) continue;
      const built: Built = { n, made: had?.made };
      this.held.set(address, built);
      this.making = this.making.then(async () => {
        if (this.gone || this.held.get(address) !== built) return;
        const made = await this.build(address, sheet!.shell, sheet!.gas!, n);
        if (this.held.get(address) !== built) return;
        built.made = made;
        this.revision++;
        this.ready();
      });
      heard(attemptAsync(() => this.making, cause => ({ kind: 'shell', cause } as const)).then(done => {
        if (done.ok) return;
        this.making = Promise.resolve();
        noteFault('The shell of a nebula could not be made; it keeps an even shell', String(done.error.cause));
      }), 'The shell of a nebula');
    }
  }

  of(address: string): MadeSheet | undefined { return this.held.get(address)?.made; }
  get waiting() { return [...this.held.values()].filter(built => built.made?.shape.n !== built.n).length; }
  destroy() { this.gone = true; this.held.clear(); }
}

export function madeSheet(key: string, made: ArrayBuffer, n: number, radiusPc: number): MadeSheet {
  const words = shapeWords(n) + lightWords(n), state = new Float32Array(made, 4 * words, SHEET_STATE);
  const shape: SheetShape = { form: NEBULA_FORM.sheet, n, shapeN: shapeSize(n), least: state[1]! / radiusPc, most: state[2]! / radiusPc, behind: state[3]!, strands: state[12]! };
  return { shape, block: { key, revision: 0, data: new Float32Array(made, 0, words).slice() } };
}
