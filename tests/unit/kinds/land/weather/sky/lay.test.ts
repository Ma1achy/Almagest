import { afterEach, expect, it, vi } from 'vitest';
import { spin } from '../../../../../../src/core/math/vec';
import { SkyWork } from '../../../../../../src/engine/render/picture/sky-work.gpu';
import { FINE } from '../../../../../../src/kinds/land/weather/columns/pages';
import { skyWriter } from '../../../../../../src/kinds/land/weather/sky/lay.gpu';
import type { SkyInputs } from '../../../../../../src/kinds/land/weather/sky/inputs';
import { recording } from '../../../../helpers/gpu';

afterEach(() => vi.unstubAllGlobals());

async function lay(stop?: 'fail' | 'move' | 'expensive' | 'orbit' | 'disc' | 'ahead') {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16, QUERY_RESOLVE: 32 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  const pages: number[] = [], columns: number[] = [], depths: number[] = [];
  let step = '', live = 0, side = 0, pageStart = 0;
  const first: number[] = [];
  const controller = new AbortController();
  const device = recording<GPUDevice>({
    limits: { maxBufferSize: 1 << 20, maxStorageBufferBindingSize: 1 << 20 },
    features: { has: () => true },
    createShaderModule: () => ({}),
    createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    pushErrorScope() {},
    popErrorScope: async () => stop === 'fail' && step === 'cloud maps spread' ? { message: 'spread refused' } : null,
    createQuerySet: () => ({ destroy() {} }),
    createBuffer({ size, label }: GPUBufferDescriptor) {
      live++;
      return { size, label, destroy() { live--; }, mapAsync: async () => { expect(label).toBe('Flat readback'); },
        getMappedRange: () => new BigUint64Array([0n, stop === 'expensive' && (step === 'cloud maps tiles' ? columns : depths).length === 1 ? 9000000n : 1000000n]).buffer, unmap() {} };
    },
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: ({ label, timestampWrites }: GPUComputePassDescriptor) => {
        step = label!;
        return { setPipeline() {}, setBindGroup() {}, end() {}, dispatchWorkgroups(x: number, y: number) {
          if (step === 'cloud maps finish') pages.push(pageStart);
          if (step === 'cloud maps tiles') {
            expect(!!timestampWrites).toBe(true);
            columns.push(Math.min(side, x * 8) * Math.min(side, y * 8));
            if (stop === 'move') controller.abort();
          }
          if (step === 'cloud star depths') depths.push(Math.min(side, x * 8) * Math.min(side, y * 8));
        } };
      },
      resolveQuerySet() {},
      copyBufferToBuffer(_: GPUBuffer, from: number, to: GPUBuffer, offset: number) {
        if (to.label === 'sky tables' && from === 0) pages.push(offset / 4);
      },
      finish() {},
    }),
    queue: { writeBuffer(_: GPUBuffer, __: number, data: ArrayBuffer) {
      const words = new Uint32Array(data);
      if (words.length === 8) {
        side = words[6]!;
        if (!side) pageStart = words[3]!;
        if (side && !first.length) first.push(words[4]!, words[5]!);
      }
      if (words.length === 28) side = words[26]!;
    }, submit() {}, onSubmittedWorkDone: async () => {} },
  });
  const work = new SkyWork(device);
  const input = {
    fine: new Float32Array(32 * FINE), land: new Float32Array(32 * 6), storms: [], windows: [],
    fineWide: 8, landWide: 8, radiusKm: 6371, hours: 48, parts: [], eye: [1, 0, 0], star: [1, 0, 0],
    sheets: stop === 'ahead' ? [1000, 1300].map((km, i) => ({
      c: spin([1, 0, 0], [0, 0, 1], km / 6371), size: 32, half: i ? 1900 : 700,
    })) : [[0, 1, 0], [1, 0, 0]].map(c => ({ c, size: 32, half: 20 })),
    layout: { pages: [{ firstWord: 0, firstSpan: 8192 }, { firstWord: 9000, firstSpan: 17192 }], firstDepth: 18000, depthOffsets: [0] },
    vols: [{ c: [1, 0, 0], half: 20, cells: 16, levels: 2, top: 18 }],
    header: 18256, words: 19000, record: { extras: [new Float32Array(592)] },
  } as unknown as SkyInputs;
  const view = { eyeKm: [stop === 'disc' ? 18475.9 : 7000, 0, 0], ahead: [-1, 0, 0], halfAngleCos: 0.99 };
  if (stop === 'orbit') Object.assign(view, { ahead: [-0.7, 0.714, 0], halfAngleCos: 0.98 });
  const result = await work.admit(controller.signal, turn => skyWriter(device)({ input, view }, turn));
  if (result.ok) result.value.destroy();
  work.destroy();
  expect(live).toBe(0);
  return { result, pages, columns, depths, first };
}

it('lays the visible sheet first, prices columns separately and lights both before handing over', async () => {
  const { result, pages, columns, depths } = await lay();
  expect(result.ok).toBe(true);
  expect(pages).toEqual([9000, 0, 18000]);
  expect(columns[0]).toBe(64);
  expect(Math.max(...columns)).toBeGreaterThan(64);
  expect(depths[0]).toBe(64);
  expect(depths.reduce((sum, n) => sum + n, 0)).toBe(512);
});

it('names a refused piece and withdraws a superseded sky without publishing', async () => {
  for (const stop of ['fail', 'move'] as const) {
    const { result, pages } = await lay(stop);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.why.includes(stop === 'fail' ? 'spread' : 'changed')).toBe(true);
    expect(pages).toEqual([]);
  }
});

it('admits one piece at a time between pictures and yields to another sky at the next boundary', async () => {
  const order: string[] = [];
  const device = recording<GPUDevice>({ features: new Set(), queue: {
    async onSubmittedWorkDone() { order.push('picture'); },
  } });
  const work = new SkyWork(device);
  work.pictureSubmitted();
  const make = (sky: string) => work.admit(new AbortController().signal, async turn => {
    for (const step of ['tiles', 'stars']) {
      const batch = await turn(step);
      expect(batch.ok && batch.value.room(64, 1024)).toBe(64);
      order.push(sky + step);
    }
  });
  await Promise.all([make('a'), make('b')]);
  expect(order).toEqual(['picture', 'atiles', 'btiles', 'astars', 'bstars']);
  work.destroy();
});

it('withholds another full group after nine milliseconds, finishes smaller pieces and recovers', async () => {
  const { result, columns, depths, pages } = await lay('expensive');
  for (const sizes of [columns, depths]) {
    expect(sizes[0]).toBe(64);
    expect(sizes[1]).toBeLessThan(64);
    expect(sizes[1]).toBeGreaterThan(0);
    expect(Math.max(...sizes.slice(2))).toBeGreaterThan(63);
  }
  expect(columns.reduce((sum, n) => sum + n, 0)).toBe(2 * 40 ** 2);
  expect(depths.reduce((sum, n) => sum + n, 0)).toBe(512);
  expect(pages).toEqual([9000, 0, 18000]);
  expect(result.ok).toBe(true);
});

it('starts the disc centre and the ground under an oblique eye in the first group', async () => {
  for (const stop of ['disc', 'orbit'] as const) {
    const { pages, first, columns } = await lay(stop);
    expect(pages).toEqual([9000, 0, 18000]);
    expect(first).toEqual([16, 16]);
    expect(columns.reduce((sum, count) => sum + count, 0)).toBe(2 * 40 ** 2);
  }
});

it('lays the offset sheet reaching under the eye before a nearer centre whose sheet misses it', async () => {
  const { result, pages } = await lay('ahead');
  expect(result.ok).toBe(true);
  expect(pages).toEqual([9000, 0, 18000]);
});
