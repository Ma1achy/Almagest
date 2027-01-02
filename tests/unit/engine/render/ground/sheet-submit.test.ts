import { expect, it, vi } from 'vitest';
import { texelM } from '../../../../../src/core/math/geometry/cube';
import { GroundSheets } from '../../../../../src/engine/render/ground/sheet.gpu';
import { SHEET_POINTS, sheetLaw } from '../../../../../src/engine/render/ground/sheet';
import { PLACE } from '../../../../../src/makers/land/terrain/landforms/scene';
import { tileForDirection } from '../../../../../src/universe/address/tile-spot';
import { mockGpuDevice } from '../../../helpers/gpu';

interface BufferMemory { readonly bytes: ArrayBuffer }

it.each([[true, 1, 40], [false, 0, 40], [false, 0, 4], [true, 0, 4]] as const)('submits sheets without a queue fence and paces them by clock %s of %s ms or by an answer in %s ms', async (timestamps, stampMs, waitMs) => {
  const grows = stampMs > 0 || waitMs < 8;
  const { device } = mockGpuDevice(timestamps);
  const events: string[] = [], batches: number[] = [];
  let nowMs = 0, passes = 0, mapped: () => void, release: () => void;
  const nextMap = () => new Promise<void>(done => { mapped = done; });
  const samples = Float32Array.from({ length: 4 * SHEET_POINTS }, (_, n) => n / 16);
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256, minStorageBufferOffsetAlignment: 256 });
  const drain = vi.fn(async () => { events.push('drain'); });
  const destroy = vi.fn();
  Object.assign(device.queue, {
    onSubmittedWorkDone: drain,
    submit() { events.push('submit'); batches.push(passes); passes = 0; },
  });
  Object.assign(device, {
    createBuffer({ size, usage }: GPUBufferDescriptor) {
      const bytes = new ArrayBuffer(size);
      if (usage === (GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC)) {
        const stride = Math.ceil(samples.byteLength / 256) * 256;
        for (let at = 0; at < size; at += stride) new Float32Array(bytes, at, samples.length).set(samples);
      }
      return { bytes, destroy, getMappedRange: () => bytes, mapAsync: () => {
        events.push('map');
        const ready = new Promise<void>(done => { release = done; });
        mapped();
        return ready;
      } };
    },
    createCommandEncoder: () => ({
      beginComputePass({ timestampWrites }: GPUComputePassDescriptor) {
        expect(!!timestampWrites).toBe(timestamps);
        passes++;
        return { setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} };
      },
      copyBufferToBuffer(from: BufferMemory, first: number, to: BufferMemory, offset: number, count: number) {
        new Uint8Array(to.bytes, offset, count).set(new Uint8Array(from.bytes, first, count));
      },
      resolveQuerySet(_queries: GPUQuerySet, first: number, count: number, to: BufferMemory, offset: number) {
        expect(first).toBe(0);
        const times = new BigUint64Array(to.bytes, offset, count);
        for (let i = 0; i < count; i += 2) times.set([100_000_000n, 100_000_000n + BigInt(stampMs * 1e6)], i);
      },
      finish: () => ({}),
    }),
  });
  try {
    const sheets = new GroundSheets(device, () => nowMs);
    const site = 'kind-terraces-white', radiusM = 6371e3, law = sheetLaw(site)!;
    const ask = { site, radiusM, ...tileForDirection(PLACE, radiusM, texelM(radiusM, 12)) };
    await sheets.open(law);
    const mappedFirst = nextMap();
    let done = false;
    const first = sheets.make(law, ask, 8).then(made => { done = true; return made; });
    const second = sheets.make(law, ask, 8), third = sheets.make(law, ask, 8);
    await mappedFirst;
    expect(events).toEqual(['submit', 'map']);
    expect(done).toBe(false);
    expect(destroy).not.toHaveBeenCalled();
    nowMs += waitMs;
    const mappedSecond = nextMap();
    release!();
    const made = await first;
    expect(new Float32Array(made.texels)).toEqual(samples);
    expect(made.chipMs).toBe(stampMs || undefined);
    expect(sheets.numbers).toMatchObject({
      groundSheetSubmitToMapMs: waitMs, groundSheetChipMs: stampMs, groundSheetTimedBatches: stampMs,
    });
    await mappedSecond;
    expect(batches).toEqual([1, grows ? 2 : 1]);
    nowMs += waitMs;
    const mappedThird = grows ? undefined : nextMap();
    release!();
    expect(new Float32Array((await second).texels)).toEqual(samples);
    if (!grows) {
      await mappedThird;
      nowMs += waitMs;
      release!();
    }
    expect(new Float32Array((await third).texels)).toEqual(samples);
    expect(drain).not.toHaveBeenCalled();
    expect(sheets.numbers).toMatchObject({
      groundSheetsMade: 3, groundSheetBatches: grows ? 2 : 3, groundSheetChipMs: 3 * stampMs,
      groundSheetSubmitToMapMs: (grows ? 2 : 3) * waitMs, groundSheetLongestSubmitToMapMs: waitMs,
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
