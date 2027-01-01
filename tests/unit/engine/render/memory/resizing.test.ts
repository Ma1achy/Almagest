import { afterEach, expect, it, vi } from 'vitest';
import { answerChipMemory } from '../../../../../src/engine/render/memory/inspect';
import { GroundSky } from '../../../../../src/engine/render/ground/sky.gpu';
import { GpuMemoryTracker } from '../../../../../src/engine/render/gpu/memory/tracker.gpu';
import { freeRetired } from '../../../../../src/engine/render/gpu/memory/retired.gpu';
import { RebuiltBuffers } from '../../../../../src/engine/render/memory/rebuilt.gpu';
import { ChipStore } from '../../../../../src/engine/render/memory/arena.gpu';
import { defaultStoreBudget } from '../../../../../src/engine/render/memory/ledger';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from '../picture/strict-device';

afterEach(() => vi.unstubAllGlobals());

const step = 4 << 20;

function open() {
  const sim = strictGpuDevice();
  let lose!: () => void;
  const loss = new Promise<void>(resolve => { lose = resolve; });
  Object.defineProperty(sim.device, 'lost', { value: loss.then(() => ({ message: 'lost', reason: 'unknown' })) });
  const store = valueOf(ChipStore.open(sim.device, { ...defaultStoreBudget(), meshVertexBytes: 5 * step }));
  const add = (key: string, bytes: number, value = 1) => store.claimAndStage(
    { kind: 'mesh', owner: 'test', key, frame: 1, bytes, pinned: true },
    { kind: 'mesh', key, priority: 1, primaryData: new Uint8Array(bytes).fill(value) });
  const flush = (frame: number, nowS = frame) => valueOf(store.flushUploads(frame, 5 * step, nowS));
  const vertices = () => sim.buffers.mock.results.flatMap(result => result.type === 'return' ? [result.value] : []).filter(buffer => buffer.label === 'Chip mesh vertices');
  return { ...sim, store, add, flush, vertices, lose };
}

it('opens without a large store, rounds first contents and keeps the ledger ceiling', () => {
  const { buffers, store, add, flush } = open();
  expect(buffers.mock.calls.filter(([desc]) => desc.size > 16 << 20)).toEqual([]);
  expect(store.allocatedGpuBytes).toBeLessThan(step);
  valueOf(add('tree', 5 * step - 4));
  expect(flush(1).uploadedItems).toBe(1);
  expect(store.meshVertices.size).toBe(5 * step);
  expect(add('extra', 8)).toMatchObject({ ok: false, error: { kind: 'budget-exceeded' } });
  expect(store.meshVertices.size).toBe(5 * step);
  store.destroy();
});

it('keeps reading the old mesh, mirrors a write behind the copy and retires only after submission', () => {
  const { store, add, flush, device, vertices, encoder } = open();
  valueOf(add('gap', 4));
  valueOf(add('held', 2 * step - 4, 7));
  flush(1);
  freeRetired(device);
  const old = store.meshVertices;
  valueOf(store.ledger.drop('mesh', 'gap', 2));
  valueOf(add('beyond', step));
  valueOf(add('rewrite', 4, 9));
  expect(flush(2).uploadedItems).toBe(1);
  expect(store.meshVertices).toBe(old);
  expect(store.ledger.isReady('mesh', 'beyond')).toBe(false);
  expect(flush(2).remainingItems).toBe(1);
  expect(encoder.copyBufferToBuffer.mock.calls.map(call => call[4])).toEqual([step]);
  const before = vertices().at(-2)!, after = vertices().at(-1)!;
  for (const buffer of [before, after]) expect(new Uint8Array(buffer.data)[0]).toBe(9);
  expect(new Uint8Array(before.data)[step]).toBe(7);
  expect(new Uint8Array(after.data)[step]).toBe(0);
  expect(flush(3).remainingItems).toBe(0);
  expect(store.meshVertices).toBe(after);
  expect(new Uint8Array(after.data)[step]).toBe(7);
  expect(before.destroyed).toBe(false);
  freeRetired(device);
  expect(before.destroyed).toBe(true);
  expect(after.destroyed).toBe(false);
  store.destroy();
});

it('shrinks after a full minute and preserves high live offsets across holes', () => {
  const { store, add, flush } = open();
  valueOf(add('low', step * 2));
  valueOf(add('high', step * 2));
  flush(1);
  valueOf(store.ledger.drop('mesh', 'low', 2));
  flush(2);
  flush(3, 62);
  expect(store.changing).toBe(false);
  valueOf(add('back', step * 2));
  valueOf(store.ledger.drop('mesh', 'high', 4));
  flush(4, 63);
  flush(5, 122.99);
  expect(store.changing).toBe(false);
  flush(6, 123);
  expect(store.changing).toBe(true);
  expect(store.meshVertices.size).toBe(step * 4);
  flush(7, 124);
  expect(store.meshVertices.size).toBe(step * 2);
  store.destroy();
});

it('releases both stores on device loss partway through growth and reports the loss', async () => {
  const { store, add, flush, lose, vertices, device: storeDevice } = open();
  valueOf(add('old', step * 2));
  flush(1);
  valueOf(add('large', step));
  flush(2);
  expect(store.changing).toBe(true);
  lose();
  await storeDevice.lost;
  expect(vertices().every(buffer => buffer.destroyed)).toBe(true);
  expect(store.flushUploads(3)).toMatchObject({ ok: false, error: { kind: 'device-fault', cause: { message: 'lost' } } });
});

it('grows brick and page slots by their byte strides and keeps the same texture tile addresses', () => {
  const { store, flush, encoder } = open();
  for (const kind of ['brick', 'page', 'texture'] satisfies ('brick' | 'page' | 'texture')[]) {
    const budget = store.ledger.budget;
    const bytes = kind === 'brick' ? budget.brickSlotBytes : kind === 'page' ? budget.pageSlotBytes : budget.textureSlotBytes;
    valueOf(store.claimAndStage({ kind, key: kind, bytes, owner: 'test', frame: 1 },
      { kind, key: kind, priority: 0, primaryData: new Uint8Array(bytes) }));
  }
  expect(flush(1).uploadedItems).toBe(3);
  expect(store.bricks.size).toBeGreaterThanOrEqual(store.ledger.budget.brickSlotBytes);
  expect(store.pages.size).toBeGreaterThanOrEqual(store.ledger.budget.pageSlotBytes);
  const first = store.textures, origin = store.textureSlotOrigin(0);
  valueOf(store.claimAndStage({ kind: 'texture', key: 'more', bytes: step, owner: 'test', frame: 2 },
    { kind: 'texture', key: 'more', priority: 0, primaryData: new Uint8Array(store.ledger.budget.textureSlotBytes) }));
  expect(flush(2).uploadedItems).toBe(1);
  expect(store.textureSlotOrigin(0)).toEqual(origin);
  expect(store.textures).not.toBe(first);
  expect(encoder.copyTextureToTexture).toHaveBeenCalledOnce();
  store.destroy();
});

it('leaves old bindings alive through submission when a different store closes', () => {
  const { device, store, add, flush, vertices } = open();
  valueOf(add('new', step));
  flush(1);
  const first = vertices()[0]!;
  valueOf(ChipStore.open(device)).destroy();
  expect(first.destroyed).toBe(false);
  freeRetired(device);
  expect(first.destroyed).toBe(true);
  store.destroy();
});

it('reports claims separately from both physical stores until the handover frame is sent', () => {
  const { device } = strictGpuDevice(), memory = new GpuMemoryTracker(device);
  const store = valueOf(ChipStore.open(device));
  const status = () => valueOf(answerChipMemory({ args: ['status'] }, store));
  const add = (frame: number, bytes: number) => {
    const key = String(frame);
    valueOf(store.claimAndStage({ kind: 'mesh', owner: 'ground', key, bytes, frame },
      { kind: 'mesh', key, priority: 0, primaryData: new Uint8Array(bytes) }));
    valueOf(store.flushUploads(frame, bytes));
  };
  expect(status()).toMatchObject({ totalBytes: 0, allocatedGpuBytes: memory.liveBytes, device: { active: true } });
  add(1, 2 * step);
  freeRetired(device);
  add(2, 4);
  const both = { label: 'Chip mesh vertices', bytes: 5 * step, count: 2 };
  expect(status()).toMatchObject({
    totalBytes: 2 * step + 4,
    stores: expect.arrayContaining([{ kind: 'mesh', endBytes: 2 * step + 4, allocatedBytes: 5 * step, changing: true }]),
    device: { byLabel: expect.arrayContaining([both]) },
  });
  valueOf(store.flushUploads(3));
  expect(memory.byLabel()).toContainEqual(both);
  freeRetired(device);
  expect(memory.byLabel()).toContainEqual({ label: 'Chip mesh vertices', bytes: 3 * step, count: 1 });
  store.destroy();
  expect(memory.liveBytes).toBe(0);
});

it('sizes rebuilt tile lists from the first dispatch and only retires them when the replacement is ready to fill', () => {
  const { device, encoder } = strictGpuDevice(), bins = new RebuiltBuffers(device);
  const need = (current: GPUBuffer | undefined, bytes: number, nowS: number) => {
    bins.nowS = nowS;
    return bins.ensure(current, bytes, GPUBufferUsage.STORAGE, 'Picture tiles');
  };
  const first = need(undefined, 2048, 1).buffer;
  expect(first.size).toBe(2048);
  const large = need(first, step + 16, 2).buffer;
  expect(large.size).toBe(2 * step);
  expect(need(large, step, 3).buffer).toBe(large);
  expect(bins.due(62.99)).toBe(false);
  expect(bins.due(63)).toBe(true);
  expect(need(large, step, 63)).toMatchObject({ changed: true, buffer: { size: step } });
  expect(encoder.copyBufferToBuffer).not.toHaveBeenCalled();
  freeRetired(device);
});

it('counts every channel of the ground sky and keeps its old texture charged until submission', () => {
  const { device } = strictGpuDevice(), memory = new GpuMemoryTracker(device), sky = new GroundSky(device);
  sky.view(960, 600);
  expect(sky.bytes).toBe(960 * 600 * 16);
  sky.view(320, 200);
  expect(memory.liveBytes).toBe((960 * 600 + 320 * 200) * 16);
  freeRetired(device);
  expect(sky.bytes).toBe(memory.liveBytes);
  sky.destroy();
  expect(sky.bytes).toBe(0);
  expect(memory.liveBytes).toBe(0);
});
