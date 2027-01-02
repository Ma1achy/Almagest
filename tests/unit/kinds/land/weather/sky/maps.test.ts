import { afterEach, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { MapMaker } from '../../../../../../src/kinds/land/weather/columns/maps.gpu';
import { FINE } from '../../../../../../src/kinds/land/weather/columns/pages';
import { nearest, pieceOf, type SkyView } from '../../../../../../src/kinds/land/weather/columns/order';
import { pageBytes, type Source } from '../../../../../../src/kinds/land/weather/columns/windows';
import { spanCount } from '../../../../../../src/kinds/land/weather/march/sky';
import { recording } from '../../../../helpers/gpu';
import { valueOf } from '../../../../names/value';

afterEach(() => vi.unstubAllGlobals());

const sheet = { size: 64, half: 60, c: [1, 0, 0] } as const;
const view: SkyView = { eyeKm: [6372, 0, 0], ahead: [0, 1, 0], halfAngleCos: 0.5 };
const source: Source = {
  radiusKm: 6371, hours: 48, fineWide: 64, landWide: 48, storms: [],
  cut: async (f, l) => succeeded({ fine: new Float32Array(f.w * f.h * FINE), land: new Float32Array(l.w * l.h * 2) }),
  stormy: async () => failed({ kind: 'weather', cause: 'unexpected cyclone' }),
};

async function lay(stop?: 'validation' | 'cancel' | 'late' | 'missing' | 'budget') {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8 });
  const store = recording<GPUBuffer>({ size: 16 + pageBytes(sheet.size) + spanCount(sheet.size) * 4 });
  const target = { store, firstWord: 4, firstSpan: 4 + pageBytes(sheet.size) / 4 };
  const copies: number[][] = [], turns: string[] = [], tiles: number[] = [], writes: string[] = [];
  const offsets: number[] = [];
  let live = 0, current = '', published = 0;
  const device = recording<GPUDevice>({
    limits: { maxStorageBufferBindingSize: store.size },
    createShaderModule: () => ({}),
    createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    pushErrorScope() {},
    popErrorScope: async () => stop === 'validation' && current === 'spread' ? { message: 'invalid spread' } : null,
    createBuffer({ size }: GPUBufferDescriptor) { live++; return { size, destroy() { live--; } }; },
    createBindGroup({ entries }: GPUBindGroupDescriptor) {
      for (const { binding, resource } of entries) if ('buffer' in resource && resource.buffer === store) {
        expect(binding).toBe(current === 'join' ? 2 : 4);
        writes.push(current);
      }
    },
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline() {}, setBindGroup() {}, end() {},
        dispatchWorkgroups(x: number, y: number) { if (current === 'tiles') tiles.push(x * y * 64); },
      }),
      copyBufferToBuffer(_: GPUBuffer, from: number, to: GPUBuffer, offset: number, size: number) {
        expect(to === store).toBe(true);
        copies.push([from, offset, size]);
      },
      finish() {},
    }),
    queue: {
      writeBuffer(_: GPUBuffer, __: number, data: ArrayBuffer) {
        const words = new Uint32Array(data);
        if (words.length === 4) offsets.push(words[2]!);
        if (words.length === 8 && !words[6]) offsets.push(words[3]!);
      },
      submit() {},
      onSubmittedWorkDone: async () => { if (stop === 'late' && current === 'join') throw Error('queue lost'); },
    },
  });
  const maker = valueOf(await MapMaker.make(device));
  const weather = stop === 'missing' ? { ...source, cut: async () => succeeded({ fine: new Float32Array(), land: new Float32Array() }) } : source;
  const result = await maker.lay(weather, sheet, target, view, async step => {
    current = step;
    turns.push(step);
    if (step === 'publish' && stop === 'cancel') return failed({ kind: 'changed' });
    if (step === 'publish') published++;
    return succeeded({ room: () => stop === 'budget' ? 0 : 192 });
  });
  expect(live).toBe(0);
  return { result, copies, turns, tiles, published, offsets, writes };
}

it('gives visible columns the first turn and keeps the far side', () => {
  const windows = nearest({ ...sheet, size: 360 }, source.radiusKm, view);
  expect(windows.length).toBe(9);
  expect(windows[0]!.x).toBe(240);
  expect(windows[0]!.y).toBe(120);
  expect(windows.at(-1)!.visible).toBe(false);
});

it('publishes all the words and their bounds together after the last join within the admitted column budget', async () => {
  const { result, copies, turns, tiles, published, offsets, writes } = await lay();
  expect(result.ok).toBe(true);
  expect(Math.max(...tiles)).toBe(192);
  expect(tiles.reduce((sum, n) => sum + n, 0)).toBe(72 ** 2);
  expect(turns.slice(-4)).toEqual(['join', 'join', 'join', 'publish']);
  const span = 4 + pageBytes(sheet.size) / 4;
  expect(offsets).toEqual([span, span, span, 4]);
  expect(writes).toEqual(['finish', 'blocks', 'join', 'join', 'join']);
  expect(copies).toEqual([]);
  expect(published).toBe(1);
});

it('leaves the previous sky untouched on refusal, cancellation, missing input and late failure', async () => {
  for (const [stop, kind] of [['validation', 'pass'], ['cancel', 'changed'], ['late', 'pass'], ['missing', 'incomplete'], ['budget', 'budget']] as const) {
    const { result, copies, published } = await lay(stop);
    expect(result.ok ? 'unexpected success' : result.error.kind).toBe(kind);
    expect(copies.length).toBe(0);
    expect(published).toBe(0);
  }
});

it('covers each column and each packed depth pair once across changes of price within a group', () => {
  for (const least of [1, 2]) {
    const visits = new Uint8Array(24 * 16), prices = [1, 5, 42, 2, 64, 192];
    let first = 0, turn = 0;
    while (first < visits.length) {
      const room = prices[turn++ % prices.length]!;
      const part = pieceOf(first, 3, 2, room, least);
      expect(part.x % least).toBe(0);
      expect(part.count).toBeGreaterThan(0);
      expect(part.count <= Math.max(least ** 2, room)).toBe(true);
      for (let y = 0; y < Math.min(part.side, part.down * 8); y++) {
        for (let x = 0; x < Math.min(part.side, part.across * 8); x++) visits[24 * (part.y + y) + part.x + x]!++;
      }
      first += part.count;
    }
    expect(visits.every(n => n === 1)).toBe(true);
  }
});

it('starts with the middle window above the air even when the lens looks towards the limb', () => {
  const orbit: SkyView = { eyeKm: [7008.1, 0, 0], ahead: [-0.6, 0.8, 0], halfAngleCos: 0.8 };
  const windows = nearest({ ...sheet, size: 360, half: 1900 }, source.radiusKm, orbit);
  expect(windows.some(window => window.visible)).toBe(true);
  expect(windows[0]!.x).toBe(120);
  expect(windows[0]!.y).toBe(120);
  expect(windows.length).toBe(9);
});
