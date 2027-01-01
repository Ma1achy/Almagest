import { expect, it, vi } from 'vitest';
import { LitCorners } from '../../../../../src/engine/render/waters/lit-corners.gpu';
import type { FlatSpace } from '../../../../../src/engine/render/debug-picture/scene';
import { valueOf } from '../../../names/value';

const space = (id: string) => ({ frame: { id }, cell: [0, 0, 0] }) as unknown as FlatSpace;

it('marks the water by the corners that stand in the light picture until newer ones have arrived', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const writeBuffer = vi.fn(), device = { createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), queue: { writeBuffer } } as unknown as GPUDevice;
  const rows = (first: number, count: number) => ({ words: Uint32Array.from({ length: 10 * count }, (_, i) => i % 10 === 7 ? 0 : first + i), count, stride: 10 });
  const spaces = [space('A1')];
  const lit = new LitCorners(device);
  lit.give(rows(0, 3), spaces);
  expect(valueOf(lit.buffer(spaces))).toBeUndefined();
  lit.stand();
  expect(valueOf(lit.buffer(spaces))!.count).toBe(3);
  expect([...writeBuffer.mock.calls[0]![2]].slice(6, 10)).toEqual([6, 0, 10, 11]);
  lit.give(rows(100, 6), spaces);
  expect(valueOf(lit.buffer(spaces))!.count).toBe(3);
  expect(writeBuffer).toHaveBeenCalledTimes(1);
  lit.stand();
  expect(valueOf(lit.buffer(spaces))!.count).toBe(6);
  expect(writeBuffer).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});

it('draws standing corners through the view of their own body when newer bodies stand before it', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const writeBuffer = vi.fn(), device = { createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), queue: { writeBuffer } } as unknown as GPUDevice;
  const lit = new LitCorners(device), framesSent = () => [...writeBuffer.mock.lastCall![2]].filter((_, i) => i % 8 === 7);
  lit.give({ words: Uint32Array.from({ length: 24 }, (_, i) => i % 8 === 7 ? 1 : i), count: 3, stride: 8 }, [space('A'), space('A1')]);
  lit.stand();
  expect(valueOf(lit.buffer([space('A'), space('A1')]))!.count).toBe(3);
  expect(framesSent()).toEqual([1, 1, 1]);
  const newer = [space('A'), space('A3'), space('A2'), space('A1')];
  expect(valueOf(lit.buffer(newer))!.count).toBe(3);
  expect(framesSent()).toEqual([3, 3, 3]);
  expect(lit.viewOf(1, newer)).toBe(3);
  valueOf(lit.buffer(newer));
  expect(writeBuffer).toHaveBeenCalledTimes(2);
  expect(valueOf(lit.buffer([space('A')])), 'a body that is gone has no water').toBeUndefined();
  vi.unstubAllGlobals();
});
