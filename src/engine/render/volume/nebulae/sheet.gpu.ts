import { broken } from '../../../../core/result';
import { computePipeline } from '../../gpu/pipelines.gpu';
import { NEBULA_FORM, type GasGrid, type SheetShape } from './contract';
import type { MadeMap } from './maps.gpu';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import { ENTRIES, JOB_BYTES, lightWords, SHEET_STATE, shapeSize, shapeWords, sheetBlocks, sheetBuildCode, sheetPasses, workFloats, type Entry, type SheetPass } from './sheet-job';

export class SheetMaker {
  private pipes?: Promise<{ layout: GPUBindGroupLayout; of: Partial<Record<Entry, GPUComputePipeline>> }>;
  constructor(private readonly device: GPUDevice) {}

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

  async build(key: string, shell: Shell, gas: GasGrid, n: number): Promise<MadeMap> {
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
}

export function madeSheet(key: string, made: ArrayBuffer, n: number, radiusPc: number): MadeMap {
  const words = shapeWords(n) + lightWords(n), state = new Float32Array(made, 4 * words, SHEET_STATE);
  const shape: SheetShape = { form: NEBULA_FORM.sheet, n, shapeN: shapeSize(n), least: state[1]! / radiusPc, most: state[2]! / radiusPc, behind: state[3]!, strands: state[12]! };
  return { shape, block: { key, revision: 0, data: new Float32Array(made, 0, words).slice() } };
}
