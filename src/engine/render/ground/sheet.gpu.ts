import { heard } from '../../../core/workers/spawn';
import { broken } from '../../../core/result';
import type { ChipHand, ChipMade } from '../../run/jobs/chip';
import { FlatTime } from '../debug-picture/time.gpu';
import { computePipeline } from '../gpu/pipelines.gpu';
import { PLACE_BYTES, placeWords, pointWords, SHEET_GROUP, SHEET_POINTS, type SheetAsk } from './sheet';

const SHEET_BYTES = 16 * SHEET_POINTS;
// source: OURS, of a frame of 16 ms: little for a sheet that mends a pixel or two, half of it while the picture is wrong by more
const LEAST_MS = 2, MOST_MS = 8;
// source: OURS, as many sheets as one batch may hold; each is a pass of its own
const TOGETHER = 16;

interface Wanted { readonly program: string; readonly ask: SheetAsk; readonly errorPx: number; done(made: ChipMade): void; fail(cause: unknown): void }
interface Program { readonly pipeline: GPUComputePipeline; sheetMs?: number }

export class GroundSheets implements ChipHand {
  private readonly programs = new Map<string, Promise<Program>>();
  private readonly waiting: Wanted[] = [];
  private stores?: { layout: GPUBindGroupLayout; group: GPUBindGroup; places: GPUBuffer; texels: GPUBuffer; step: number };
  private busy = false;
  private readonly time?: FlatTime;
  readonly numbers = { groundSheetsMade: 0, groundSheetBatches: 0, groundSheetCompileMs: 0,
    groundSheetChipMs: 0, groundSheetTimedBatches: 0, groundSheetSubmitToMapMs: 0, groundSheetLongestSubmitToMapMs: 0 };

  constructor(private readonly device: GPUDevice, private readonly nowMs: () => number) {
    if (device.features.has('timestamp-query')) this.time = new FlatTime(device, {}, 'external');
  }

  private get store() {
    if (this.stores) return this.stores;
    const { device } = this, visibility = GPUShaderStage.COMPUTE, label = 'Ground sheets', step = Math.ceil(PLACE_BYTES / device.limits.minUniformBufferOffsetAlignment) * device.limits.minUniformBufferOffsetAlignment;
    const layout = device.createBindGroupLayout({ label, entries: [
      { binding: 0, visibility, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: PLACE_BYTES } },
      { binding: 1, visibility, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility, buffer: { type: 'storage', hasDynamicOffset: true, minBindingSize: SHEET_BYTES } },
    ] });
    const places = device.createBuffer({ label, size: TOGETHER * step, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const texels = device.createBuffer({ label, size: TOGETHER * this.stride, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const words = pointWords(), points = device.createBuffer({ label, size: words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(points, 0, words);
    const group = device.createBindGroup({ label, layout, entries: [{ binding: 0, resource: { buffer: places, size: PLACE_BYTES } }, { binding: 1, resource: { buffer: points } }, { binding: 2, resource: { buffer: texels, size: SHEET_BYTES } }] });
    return this.stores = { layout, group, places, texels, step };
  }
  private get stride() { const least = this.device.limits.minStorageBufferOffsetAlignment; return Math.ceil(SHEET_BYTES / least) * least; }

  private program(law: string) {
    let program = this.programs.get(law);
    if (!program) this.programs.set(law, program = (async () => {
      const { sheetCode, sheetText } = await import('./sheet-code'), text = await sheetText(law), { device } = this;
      if (!text.ok) return broken('No law of the ground is written for the chip: ' + law);
      const startMs = this.nowMs(), module = device.createShaderModule({ label: 'Ground sheet ' + law, code: sheetCode(text.value) });
      const made = await computePipeline(device, 'Ground sheet ' + law, { layout: device.createPipelineLayout({ bindGroupLayouts: [this.store.layout] }), compute: { module, entryPoint: 'sheet' } });
      this.numbers.groundSheetCompileMs += this.nowMs() - startMs;
      return made.ok ? { pipeline: made.value } : broken(made.error.message);
    })());
    return program;
  }

  async open(law: string) { await this.program(law); }

  make(program: string, ask: object, errorPx: number): Promise<ChipMade> {
    return new Promise((done, fail) => {
      this.waiting.push({ program, ask: ask as SheetAsk, errorPx, done, fail });
      if (!this.busy) heard(this.run(), 'Laying the sheets of the ground');
    });
  }

  private async run() {
    this.busy = true;
    while (this.waiting.length) {
      const program = this.waiting.reduce((most, one) => one.errorPx > most.errorPx ? one : most).program;
      const wanted = this.waiting.filter(one => one.program === program).sort((a, b) => b.errorPx - a.errorPx);
      let batch = wanted.slice(0, 1);
      try {
        const own = await this.program(program), budgetMs = Math.min(MOST_MS, Math.max(LEAST_MS, wanted[0]!.errorPx));
        batch = wanted.slice(0, own.sheetMs ? Math.min(TOGETHER, Math.max(1, Math.floor(budgetMs / own.sheetMs))) : 1);
        const made = await this.batch(own, batch);
        batch.forEach((one, n) => { one.done(made[n]!); });
      } catch (cause) { for (const one of batch) one.fail(cause); }
      for (const one of batch) this.waiting.splice(this.waiting.indexOf(one), 1);
    }
    this.busy = false;
  }

  private async batch(program: Program, wanted: readonly Wanted[]): Promise<ChipMade[]> {
    const { device, stride, numbers, time } = this, { group, places, texels, step } = this.store, size = wanted.length * stride;
    time?.begin(wanted.length);
    const back = device.createBuffer({ label: 'Ground sheets, read', size: size + (time?.readingBytes ?? 0), usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    try {
      const encoder = device.createCommandEncoder({ label: 'Ground sheets' });
      wanted.forEach(({ ask }, n) => {
        device.queue.writeBuffer(places, n * step, placeWords(ask));
        const pass = encoder.beginComputePass({ label: 'Ground sheet', timestampWrites: time?.forPass(n) });
        pass.setPipeline(program.pipeline);
        pass.setBindGroup(0, group, [n * step, n * stride]);
        pass.dispatchWorkgroups(Math.ceil(SHEET_POINTS / SHEET_GROUP));
        pass.end();
      });
      encoder.copyBufferToBuffer(texels, 0, back, 0, size);
      time?.resolve(encoder, back, size);
      const commands = encoder.finish();
      const startMs = this.nowMs();
      device.queue.submit([commands]);
      await back.mapAsync(GPUMapMode.READ);
      const submitToMapMs = this.nowMs() - startMs, whole = back.getMappedRange(), elapsedMs = time?.readTimes(whole, size);
      const isTimed = elapsedMs !== undefined && elapsedMs > 0;
      // source: OURS, a chip without clocks, or one too coarse for so short a work, is timed from submission to answer, which is never less than the work itself
      program.sheetMs = (isTimed ? elapsedMs : submitToMapMs) / wanted.length;
      if (isTimed) {
        numbers.groundSheetChipMs += elapsedMs;
        numbers.groundSheetTimedBatches++;
      }
      numbers.groundSheetsMade += wanted.length;
      numbers.groundSheetBatches++;
      numbers.groundSheetSubmitToMapMs += submitToMapMs;
      numbers.groundSheetLongestSubmitToMapMs = Math.max(numbers.groundSheetLongestSubmitToMapMs, submitToMapMs);
      return wanted.map((_, n) => {
        const chipMs = time?.eachMs[n];
        return { texels: whole.slice(n * stride, n * stride + SHEET_BYTES), ...chipMs !== undefined && chipMs > 0 && { chipMs } };
      });
    } finally {
      back.destroy();
    }
  }
}
